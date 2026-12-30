CREATE TABLE IF NOT EXISTS t_operation_log (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT NOT NULL, action VARCHAR(32) NOT NULL,
 target VARCHAR(160) NOT NULL, before_value TEXT, after_value TEXT, reason VARCHAR(240),
 logged_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL, INDEX(logged_at)
);
CREATE TABLE IF NOT EXISTS t_cancelled_event (
 event_id BIGINT PRIMARY KEY, reason VARCHAR(200) NOT NULL,
 cancelled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(event_id) REFERENCES t_event(id)
);
CREATE TABLE IF NOT EXISTS t_retired_team (
 team_id BIGINT PRIMARY KEY, retired_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(team_id) REFERENCES t_team(id)
);
CREATE TABLE IF NOT EXISTS t_withdrawn_entry (
 id BIGINT PRIMARY KEY, event_id BIGINT NOT NULL, team_id BIGINT NOT NULL,
 captain_id BIGINT NOT NULL, submitted_at DATETIME NOT NULL,
 withdrawn_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 previous_status VARCHAR(12) NOT NULL, roster JSON NOT NULL,
 FOREIGN KEY(event_id) REFERENCES t_event(id), FOREIGN KEY(team_id) REFERENCES t_team(id)
);

CREATE TABLE IF NOT EXISTS t_match_detail (
 match_id BIGINT PRIMARY KEY, stage VARCHAR(24) NOT NULL, round_label VARCHAR(24) NOT NULL,
 best_of TINYINT NOT NULL, games JSON NOT NULL,
 FOREIGN KEY(match_id) REFERENCES t_match(id),
 CHECK(best_of IN (1,3,5) AND JSON_TYPE(games)='ARRAY')
);
CREATE TABLE IF NOT EXISTS t_team_tag (
 team_id BIGINT PRIMARY KEY, tag VARCHAR(16) NOT NULL,
 FOREIGN KEY(team_id) REFERENCES t_team(id)
);

CREATE TABLE IF NOT EXISTS t_event_options (
 event_id BIGINT PRIMARY KEY, format VARCHAR(10) NOT NULL DEFAULT 'SINGLE', best_of TINYINT NOT NULL DEFAULT 3,
 rules VARCHAR(800) NOT NULL DEFAULT '', prizes VARCHAR(240) NOT NULL DEFAULT '', bulletin VARCHAR(600) NOT NULL DEFAULT '',
 seeds JSON, FOREIGN KEY(event_id) REFERENCES t_event(id) ON DELETE CASCADE,
 CHECK(format IN ('SINGLE','DOUBLE','GROUP','SWISS')), CHECK(best_of IN (1,3,5))
);
CREATE TABLE IF NOT EXISTS t_art (
 kind VARCHAR(8) NOT NULL, owner_id BIGINT NOT NULL, image MEDIUMBLOB NOT NULL,
 revision BIGINT NOT NULL DEFAULT 1, PRIMARY KEY(kind,owner_id)
);
CREATE TABLE IF NOT EXISTS t_ack (
 user_id BIGINT NOT NULL, notice_key VARCHAR(150) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,notice_key)
);
CREATE TABLE IF NOT EXISTS t_checkin (
 match_id BIGINT NOT NULL, team_id BIGINT NOT NULL, actor_id BIGINT NOT NULL, arrived_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(match_id,team_id), FOREIGN KEY(match_id) REFERENCES t_match(id)
);
CREATE TABLE IF NOT EXISTS t_forfeit (
 match_id BIGINT PRIMARY KEY, team_id BIGINT NOT NULL, reason VARCHAR(200) NOT NULL,
 FOREIGN KEY(match_id) REFERENCES t_match(id)
);
CREATE TABLE IF NOT EXISTS t_appeal (
 id BIGINT PRIMARY KEY AUTO_INCREMENT, match_id BIGINT NOT NULL, user_id BIGINT NOT NULL, reason VARCHAR(300) NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, ruling VARCHAR(300), judge_id BIGINT, resolved_at DATETIME,
 FOREIGN KEY(match_id) REFERENCES t_match(id), UNIQUE(match_id,user_id)
);

CREATE TABLE IF NOT EXISTS t_recruit (
 team_id BIGINT PRIMARY KEY, need VARCHAR(40) NOT NULL, level TINYINT NOT NULL,
 available VARCHAR(16) NOT NULL, description VARCHAR(180) NOT NULL,
 updated DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(team_id) REFERENCES t_team(id)
);
CREATE TABLE IF NOT EXISTS t_player_card (
 user_id BIGINT PRIMARY KEY, game_code VARCHAR(24) NOT NULL, specialty VARCHAR(40) NOT NULL,
 level TINYINT NOT NULL, available VARCHAR(16) NOT NULL, bio VARCHAR(180) NOT NULL,
 visible TINYINT NOT NULL DEFAULT 0, FOREIGN KEY(user_id) REFERENCES t_user(id)
);
CREATE TABLE IF NOT EXISTS t_invite (
 team_id BIGINT NOT NULL, user_id BIGINT NOT NULL, sender_id BIGINT NOT NULL,
 sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(team_id,user_id),
 FOREIGN KEY(team_id) REFERENCES t_team(id), FOREIGN KEY(user_id) REFERENCES t_user(id)
);
CREATE TABLE IF NOT EXISTS t_planner_lock (id INT PRIMARY KEY);
INSERT IGNORE INTO t_planner_lock VALUES(1);
CREATE TABLE IF NOT EXISTS t_resource_plan (
 event_id BIGINT PRIMARY KEY, venue VARCHAR(50) NOT NULL, equipment VARCHAR(120) NOT NULL,
 hours INT NOT NULL, rest INT NOT NULL, FOREIGN KEY(event_id) REFERENCES t_event(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS t_revision (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, match_id BIGINT NOT NULL, old_version INT NOT NULL,
 games JSON NOT NULL, actor_id BIGINT NOT NULL, reason VARCHAR(200) NOT NULL,
 revised_at DATETIME DEFAULT CURRENT_TIMESTAMP, INDEX(match_id,old_version)
);
CREATE TABLE IF NOT EXISTS t_visibility (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,event_id BIGINT NOT NULL,visible TINYINT NOT NULL,
 changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), estimated TINYINT NOT NULL DEFAULT 0,
 INDEX(event_id,changed_at,id)
);
INSERT INTO t_visibility(event_id,visible,changed_at,estimated)
SELECT e.id,1,e.created_at,1 FROM t_event e
WHERE e.status<>'DRAFT' AND NOT EXISTS (SELECT 1 FROM t_visibility v WHERE v.event_id=e.id);
INSERT INTO t_visibility(event_id,visible,changed_at,estimated)
SELECT e.id,0,GREATEST(e.created_at,COALESCE(c.cancelled_at,(SELECT MAX(m.finished_at) FROM t_match m WHERE m.event_id=e.id),e.start_at)),1
FROM t_event e LEFT JOIN t_cancelled_event c ON c.event_id=e.id
WHERE (e.status='FINISHED' OR c.event_id IS NOT NULL)
 AND NOT EXISTS (SELECT 1 FROM t_visibility v WHERE v.event_id=e.id AND v.visible=0);
