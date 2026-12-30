CREATE TABLE refresh_tokens(
    id INT PRIMARY KEY AUTO_INCREMENT,
    family_id CHAR(36) NOT NULL,
    token_hash CHAR(64) NOT NUll,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at DATETIME DEFAULT NULL,

    CONSTRAINT uq_refresh_tokens_hash
        UNIQUE (token_hash),
    
    CONSTRAINT fk_refresh_tokens_family
        FOREIGN KEY (family_id)
        REFERENCES refresh_token_families(id)
        ON DELETE CASCADE
        ON UPDATE RESTRICT,

    INDEX idx_refresh_tokens_family_id(family_id)
) ENGINE = InnoDB;