CREATE TABLE IF NOT EXISTS buddy_message (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  buddy_id BIGINT NOT NULL,
  user_id BIGINT NOT NULL,
  content VARCHAR(200) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bmsg_buddy FOREIGN KEY (buddy_id) REFERENCES buddy_post(id),
  CONSTRAINT fk_bmsg_user FOREIGN KEY (user_id) REFERENCES `user`(id),
  INDEX idx_bmsg_buddy (buddy_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
