-- 仅供新建项目库使用。若库名已存在则中止，不覆盖旧数据。
CREATE DATABASE shishan_esports CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE shishan_esports;

CREATE TABLE t_user (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 student_no VARCHAR(24) NOT NULL UNIQUE,
 nickname VARCHAR(32) NOT NULL,
 password_hash VARCHAR(100) NOT NULL,
 role VARCHAR(12) NOT NULL DEFAULT 'STUDENT',
 enabled TINYINT NOT NULL DEFAULT 1,
 session_version INT NOT NULL DEFAULT 0,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (role IN ('STUDENT','REF','ADMIN'))
);
CREATE TABLE t_team (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 game_code VARCHAR(24) NOT NULL,
 team_name VARCHAR(40) NOT NULL,
 captain_id BIGINT NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(game_code,team_name)
);
CREATE TABLE t_team_member (
 team_id BIGINT NOT NULL,
 user_id BIGINT NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
 applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_at DATETIME,
 PRIMARY KEY(team_id,user_id),
 FOREIGN KEY(team_id) REFERENCES t_team(id),
 INDEX(user_id,status),
 CHECK (status IN ('PENDING','JOINED','REJECTED','LEFT'))
);
CREATE TABLE t_event (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(80) NOT NULL,
 game_code VARCHAR(24) NOT NULL,
 capacity TINYINT NOT NULL,
 deadline DATETIME NOT NULL,
 start_at DATETIME NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'DRAFT',
 creator_id BIGINT NOT NULL,
 champion_id BIGINT,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(champion_id) REFERENCES t_team(id),
 INDEX(status,start_at),
 CONSTRAINT event_size CHECK (capacity IN (4,8,16,32) OR (status='FINISHED' AND capacity=19)),
 CHECK (deadline < start_at),
 CHECK (status IN ('DRAFT','OPEN','DRAWN','PUBLISHED','FINISHED'))
);
CREATE TABLE t_entry (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT NOT NULL,
 team_id BIGINT NOT NULL,
 captain_id BIGINT NOT NULL,
 status VARCHAR(12) NOT NULL DEFAULT 'PENDING',
 active_flag TINYINT DEFAULT 1,
 submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewer_id BIGINT,
 reviewed_at DATETIME,
 reason VARCHAR(200),
 UNIQUE(event_id,team_id,active_flag), UNIQUE(id,event_id),
 INDEX(event_id,status), INDEX(submitted_at),
 FOREIGN KEY(event_id) REFERENCES t_event(id),
 FOREIGN KEY(team_id) REFERENCES t_team(id),
 CHECK ((status IN ('PENDING','APPROVED') AND active_flag IS NOT NULL AND active_flag=1)
     OR (status='REJECTED' AND active_flag IS NULL AND reason IS NOT NULL AND CHAR_LENGTH(TRIM(reason))>0))
);
CREATE TABLE t_entry_player (
 entry_id BIGINT NOT NULL,
 user_id BIGINT NOT NULL,
 event_id BIGINT NOT NULL,
 nickname VARCHAR(32) NOT NULL,
 active_flag TINYINT DEFAULT 1,
 PRIMARY KEY(entry_id,user_id),
 UNIQUE(event_id,user_id,active_flag),
 FOREIGN KEY(entry_id,event_id) REFERENCES t_entry(id,event_id),
 CHECK(active_flag=1 OR active_flag IS NULL)
);
CREATE TABLE t_match (
 id BIGINT AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT NOT NULL,
 round_no TINYINT NOT NULL,
 slot_no TINYINT NOT NULL,
 team_a BIGINT, team_b BIGINT, referee_id BIGINT, start_at DATETIME,
 status VARCHAR(12) NOT NULL DEFAULT 'WAITING',
 winner_id BIGINT, version INT NOT NULL DEFAULT 0, finished_at DATETIME,
 UNIQUE(event_id,round_no,slot_no), UNIQUE(referee_id,start_at),
 FOREIGN KEY(event_id) REFERENCES t_event(id),
 FOREIGN KEY(team_a) REFERENCES t_team(id),
 FOREIGN KEY(team_b) REFERENCES t_team(id),
 FOREIGN KEY(winner_id) REFERENCES t_team(id),
 CHECK(team_a<>team_b),
 CHECK(round_no>0 AND slot_no>0),
 CHECK(status IN ('WAITING','READY','LIVE','FINISHED')),
 CHECK(winner_id IS NULL OR (team_a IS NOT NULL AND team_b IS NOT NULL AND winner_id IN (team_a,team_b)))
);
CREATE TABLE t_game (
 match_id BIGINT NOT NULL, game_no TINYINT NOT NULL,
 winner_id BIGINT NOT NULL, referee_id BIGINT,
 request_id CHAR(36) NOT NULL UNIQUE, base_version INT NOT NULL,
 recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(match_id,game_no),
 FOREIGN KEY(match_id) REFERENCES t_match(id),
 FOREIGN KEY(winner_id) REFERENCES t_team(id),
 CONSTRAINT game_number CHECK(game_no BETWEEN 1 AND 5)
);
CREATE TABLE t_rating_change (
 match_id BIGINT NOT NULL, team_id BIGINT NOT NULL,
 rating_before INT NOT NULL, delta INT NOT NULL, settled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(match_id,team_id), INDEX(team_id,settled_at),
 FOREIGN KEY(match_id) REFERENCES t_match(id), FOREIGN KEY(team_id) REFERENCES t_team(id),
 CHECK(ABS(delta)<=32)
);
CREATE TABLE t_view_daily (
 user_id BIGINT NOT NULL, event_id BIGINT NOT NULL, view_date DATE NOT NULL,
 PRIMARY KEY(user_id,event_id,view_date), INDEX(view_date,event_id,user_id)
);
CREATE TABLE t_favorite (
 user_id BIGINT NOT NULL, event_id BIGINT NOT NULL,
 enabled TINYINT NOT NULL DEFAULT 1, changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,event_id), INDEX(event_id,enabled),
 CHECK(enabled IN (0,1))
);
CREATE TABLE t_similarity (
 event_id BIGINT NOT NULL, neighbor_id BIGINT NOT NULL,
 similarity DECIMAL(9,8) NOT NULL, trained_at DATETIME NOT NULL,
 PRIMARY KEY(event_id,neighbor_id), INDEX(event_id,similarity),
 CHECK(event_id<>neighbor_id AND similarity>0 AND similarity<=1)
);
