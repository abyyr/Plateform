CREATE DATABASE IF NOT EXISTS plateformelearning
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'plateformelearning'@'localhost'
  IDENTIFIED BY '<mot de passe depuis .env>';

GRANT ALL PRIVILEGES ON plateformelearning.* TO 'plateformelearning'@'localhost';

FLUSH PRIVILEGES;

USE plateformelearning;
