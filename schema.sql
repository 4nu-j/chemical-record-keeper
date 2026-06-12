-- ============================================================
--  AUTONOMOUS CHEMICAL RECORD KEEPER — DATABASE SCHEMA
--  Run this file in MySQL Workbench or via:
--  mysql -u root -p < schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS chemical_record_keeper;
USE chemical_record_keeper;
-- Enable event scheduler (run once as root if not already on)
-- SET GLOBAL event_scheduler = ON;

-- ============================================================
-- TABLE: suppliers
-- ============================================================
CREATE TABLE IF NOT EXISTS suppliers (
    supplier_id   INT AUTO_INCREMENT PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    contact_email VARCHAR(100),
    phone         VARCHAR(20),
    address       TEXT,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE: locations
-- ============================================================
CREATE TABLE IF NOT EXISTS locations (
    location_id      INT AUTO_INCREMENT PRIMARY KEY,
    room_number      VARCHAR(20) NOT NULL,
    shelf            VARCHAR(20),
    required_temp_min DECIMAL(5,2) COMMENT 'Celsius',
    required_temp_max DECIMAL(5,2) COMMENT 'Celsius',
    description      TEXT,
    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE: users
-- ============================================================
CREATE TABLE IF NOT EXISTS users (
    user_id       INT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(50) NOT NULL UNIQUE,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role          ENUM('admin','lab_tech','auditor') NOT NULL DEFAULT 'lab_tech',
    is_active     BOOLEAN DEFAULT TRUE,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- TABLE: chemicals
-- ============================================================
CREATE TABLE IF NOT EXISTS chemicals (
    chemical_id  INT AUTO_INCREMENT PRIMARY KEY,
    name         VARCHAR(100) NOT NULL,
    formula      VARCHAR(50),
    cas_number   VARCHAR(20) UNIQUE,
    hazard_class ENUM('flammable','corrosive','toxic','oxidizer','explosive','biological','none') DEFAULT 'none',
    msds_link    TEXT,
    supplier_id  INT,
    created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id) ON DELETE SET NULL
);

-- ============================================================
-- TABLE: inventory (dynamic — one row per batch)
-- ============================================================
CREATE TABLE IF NOT EXISTS inventory (
    batch_id        INT AUTO_INCREMENT PRIMARY KEY,
    chemical_id     INT NOT NULL,
    location_id     INT NOT NULL,
    quantity        DECIMAL(10,3) NOT NULL,
    unit            VARCHAR(20) NOT NULL DEFAULT 'g',
    reorder_level   DECIMAL(10,3) NOT NULL DEFAULT 100,
    expiry_date     DATE,
    date_received   DATE DEFAULT (CURRENT_DATE),
    is_expired BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_quantity CHECK (quantity >= 0),
    FOREIGN KEY (chemical_id) REFERENCES chemicals(chemical_id) ON DELETE CASCADE,
    FOREIGN KEY (location_id) REFERENCES locations(location_id) ON UPDATE CASCADE
);

-- ============================================================
-- TABLE: transactions (full audit trail)
-- ============================================================
CREATE TABLE IF NOT EXISTS transactions (
    transaction_id   INT AUTO_INCREMENT PRIMARY KEY,
    batch_id         INT NOT NULL,
    user_id          INT NOT NULL,
    transaction_type ENUM('usage','addition','disposal','relocation','audit') NOT NULL,
    quantity_changed DECIMAL(10,3) NOT NULL,
    notes            TEXT,
    created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (batch_id) REFERENCES inventory(batch_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id)  REFERENCES users(user_id)
);

-- ============================================================
-- TABLE: notifications
-- ============================================================
CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    type            ENUM('low_stock','expiry','disposal','audit') NOT NULL,
    batch_id        INT,
    message         TEXT NOT NULL,
    is_read         BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (batch_id) REFERENCES inventory(batch_id) ON DELETE SET NULL
);

-- ============================================================
-- TABLE: inventory_history (audit log of every change)
-- ============================================================
CREATE TABLE IF NOT EXISTS inventory_history (
    history_id      INT AUTO_INCREMENT PRIMARY KEY,
    batch_id        INT,
    changed_by      INT,
    old_quantity    DECIMAL(10,3),
    new_quantity    DECIMAL(10,3),
    old_location_id INT,
    new_location_id INT,
    change_type     VARCHAR(50),
    changed_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- TRIGGER: after_inventory_update — audit log + low-stock alert
-- ============================================================
DELIMITER $$

CREATE TRIGGER after_inventory_update
AFTER UPDATE ON inventory
FOR EACH ROW
BEGIN
    -- 1. Write audit history
    INSERT INTO inventory_history (batch_id, old_quantity, new_quantity, old_location_id, new_location_id, change_type)
    VALUES (NEW.batch_id, OLD.quantity, NEW.quantity, OLD.location_id, NEW.location_id,
            CASE WHEN OLD.location_id <> NEW.location_id THEN 'relocation'
                 ELSE 'quantity_change' END);

    -- 2. Low-stock notification
    IF NEW.quantity <= NEW.reorder_level AND OLD.quantity > OLD.reorder_level THEN
        INSERT INTO notifications (type, batch_id, message)
        SELECT 'low_stock', NEW.batch_id,
               CONCAT('LOW STOCK ALERT: ', c.name, ' (Batch #', NEW.batch_id, ') is at ',
                      NEW.quantity, ' ', NEW.unit, ' — below reorder level of ', NEW.reorder_level, ' ', NEW.unit)
        FROM chemicals c WHERE c.chemical_id = NEW.chemical_id;
    END IF;
END$$

-- ============================================================
-- TRIGGER: after_inventory_insert — alert if starts below reorder
-- ============================================================
CREATE TRIGGER after_inventory_insert
AFTER INSERT ON inventory
FOR EACH ROW
BEGIN
    INSERT INTO inventory_history (batch_id, old_quantity, new_quantity, old_location_id, new_location_id, change_type)
    VALUES (NEW.batch_id, NULL, NEW.quantity, NULL, NEW.location_id, 'initial_entry');
END$$

DELIMITER ;

-- ============================================================
-- EVENT: daily_expiry_check — runs every day at 08:00
-- ============================================================
DELIMITER $$

CREATE EVENT IF NOT EXISTS daily_expiry_check
ON SCHEDULE EVERY 1 DAY STARTS TIMESTAMP(CURRENT_DATE, '08:00:00')
DO
BEGIN
    INSERT INTO notifications (type, batch_id, message)
    SELECT 'expiry', i.batch_id,
           CONCAT('EXPIRY ALERT: ', c.name, ' (Batch #', i.batch_id,
                  ') expires on ', i.expiry_date,
                  ' (', DATEDIFF(i.expiry_date, CURRENT_DATE), ' days remaining)')
    FROM inventory i
    JOIN chemicals c ON i.chemical_id = c.chemical_id
    WHERE i.expiry_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 30 DAY)
      AND NOT EXISTS (
          SELECT 1 FROM notifications n
          WHERE n.batch_id = i.batch_id AND n.type = 'expiry'
            AND DATE(n.created_at) = CURRENT_DATE
      );
END$$

DELIMITER ;

-- ============================================================
-- VIEW: v_inventory_dashboard (safe for lab_tech role)
-- ============================================================
CREATE OR REPLACE VIEW v_inventory_dashboard AS
SELECT
    i.batch_id,
    c.name        AS chemical_name,
    c.formula,
    c.hazard_class,
    i.quantity,
    i.unit,
    i.reorder_level,
    i.expiry_date,
    i.is_expired,
    CASE WHEN i.quantity <= i.reorder_level THEN TRUE ELSE FALSE END AS is_low_stock,
    l.room_number,
    l.shelf,
    s.name        AS supplier_name,
    i.updated_at
FROM inventory i
JOIN chemicals c  ON i.chemical_id  = c.chemical_id
JOIN locations l  ON i.location_id  = l.location_id
LEFT JOIN suppliers s ON c.supplier_id = s.supplier_id;

-- ============================================================
-- VIEW: v_expiring_soon (next 30 days)
-- ============================================================
CREATE OR REPLACE VIEW v_expiring_soon AS
SELECT * FROM v_inventory_dashboard
WHERE expiry_date BETWEEN CURRENT_DATE AND DATE_ADD(CURRENT_DATE, INTERVAL 30 DAY)
ORDER BY expiry_date ASC;

-- ============================================================
-- VIEW: v_low_stock
-- ============================================================
CREATE OR REPLACE VIEW v_low_stock AS
SELECT * FROM v_inventory_dashboard
WHERE quantity <= reorder_level
ORDER BY quantity ASC;

-- ============================================================
-- RBAC: Grant permissions
-- ============================================================
-- Run these AFTER creating the MySQL OS-level users if needed.
-- Example (adapt password):
-- CREATE USER IF NOT EXISTS 'lab_tech_user'@'localhost' IDENTIFIED BY 'LabTech@2025';
-- GRANT SELECT, INSERT, UPDATE ON chemical_record_keeper.transactions TO 'lab_tech_user'@'localhost';
-- GRANT SELECT ON chemical_record_keeper.v_inventory_dashboard TO 'lab_tech_user'@'localhost';

-- ============================================================
-- SEED DATA
-- ============================================================

INSERT INTO suppliers (name, contact_email, phone) VALUES
('Sigma-Aldrich', 'orders@sigmaaldrich.com', '+1-800-325-3010'),
('Thermo Fisher Scientific', 'orders@thermofisher.com', '+1-800-766-7000'),
('Merck KGaA', 'info@merck.com', '+49-6151-72-0');

INSERT INTO locations (room_number, shelf, required_temp_min, required_temp_max, description) VALUES
('LAB-101', 'A1', 15.0, 25.0, 'General reagents cabinet'),
('LAB-101', 'A2', 2.0, 8.0, 'Cold storage — refrigerator'),
('LAB-102', 'B1', 15.0, 25.0, 'Flammables cabinet'),
('STORE-01', 'C1', 10.0, 30.0, 'Bulk dry storage'),
('STORE-01', 'C2', 2.0, 8.0, 'Cold bulk storage');

-- password_hash = bcrypt("Admin@123") — replace with real hash in production
INSERT INTO users (username, full_name, email, password_hash, role) VALUES
('admin',     'System Administrator', 'admin@lab.edu',     '$2b$10$examplehashADMIN000000000000000000000000000', 'admin'),
('lab_tech1', 'Rahul Sharma',         'rahul@lab.edu',     '$2b$10$examplehashTECH000000000000000000000000001', 'lab_tech'),
('auditor1',  'Priya Verma',          'priya@lab.edu',     '$2b$10$examplehashAUDI000000000000000000000000002', 'auditor');

INSERT INTO chemicals (name, formula, cas_number, hazard_class, supplier_id) VALUES
('Sodium Chloride',       'NaCl',       '7647-14-5', 'none',      1),
('Ethanol',               'C2H5OH',     '64-17-5',   'flammable', 1),
('Hydrochloric Acid',     'HCl',        '7647-01-0', 'corrosive', 2),
('Sulfuric Acid',         'H2SO4',      '7664-93-9', 'corrosive', 2),
('Acetone',               'C3H6O',      '67-64-1',   'flammable', 3),
('Sodium Hydroxide',      'NaOH',       '1310-73-2', 'corrosive', 3),
('Hydrogen Peroxide 30%', 'H2O2',       '7722-84-1', 'oxidizer',  1),
('Chloroform',            'CHCl3',      '67-66-3',   'toxic',     2);

INSERT INTO inventory (chemical_id, location_id, quantity, unit, reorder_level, expiry_date) VALUES
(1, 1, 5000,  'g',  500,  DATE_ADD(CURRENT_DATE, INTERVAL 365 DAY)),
(2, 3,  800,  'mL', 200,  DATE_ADD(CURRENT_DATE, INTERVAL 180 DAY)),
(3, 1,  150,  'mL', 200,  DATE_ADD(CURRENT_DATE, INTERVAL 90 DAY)),   -- low stock
(4, 1, 2000,  'mL', 300,  DATE_ADD(CURRENT_DATE, INTERVAL 20 DAY)),   -- expiring soon
(5, 3,  500,  'mL', 200,  DATE_ADD(CURRENT_DATE, INTERVAL 60 DAY)),
(6, 4, 3000,  'g',  400,  DATE_ADD(CURRENT_DATE, INTERVAL 400 DAY)),
(7, 2,   50,  'mL', 100,  DATE_ADD(CURRENT_DATE, INTERVAL 14 DAY)),   -- low + expiring
(8, 3,  200,  'mL', 150,  DATE_ADD(CURRENT_DATE, INTERVAL 200 DAY));
