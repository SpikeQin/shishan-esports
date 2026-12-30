CREATE TABLE IF NOT EXISTS t_preference(
 user_id BIGINT PRIMARY KEY, preferences JSON NOT NULL, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS t_feedback(
 user_id BIGINT NOT NULL,event_id BIGINT NOT NULL,kind VARCHAR(8) NOT NULL,changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,event_id),CHECK(kind IN ('HIDE','LESS'))
);
CREATE TABLE IF NOT EXISTS t_rank_config(
 id INT PRIMARY KEY,cf INT NOT NULL,affinity INT NOT NULL,game INT NOT NULL,following INT NOT NULL,heat INT NOT NULL,diversity INT NOT NULL
);
INSERT IGNORE INTO t_rank_config VALUES(1,45,20,25,35,10,12);
CREATE TABLE IF NOT EXISTS t_mark_journal (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,user_id BIGINT NOT NULL,event_id BIGINT NOT NULL,enabled TINYINT NOT NULL,
 changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 INDEX(user_id,event_id,changed_at,id),INDEX(changed_at)
);
INSERT INTO t_mark_journal(user_id,event_id,enabled,changed_at)
SELECT f.user_id,f.event_id,f.enabled,f.changed_at FROM t_favorite f
WHERE NOT EXISTS(SELECT 1 FROM t_mark_journal j WHERE j.user_id=f.user_id AND j.event_id=f.event_id);
