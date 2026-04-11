-- MySQL schema for auth + saves
-- Create a database first (example):
--   CREATE DATABASE minecraft CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
-- Then run this file against that database.

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(32) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS saves (
  user_id BIGINT UNSIGNED NOT NULL,
  edits JSON NOT NULL,
  state JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    slot VARCHAR(32) NOT NULL DEFAULT 'world1',
    PRIMARY KEY (user_id, slot),
  CONSTRAINT fk_saves_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
