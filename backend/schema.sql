-- backend/schema.sql

CREATE TABLE IF NOT EXISTS episodes (
    episode_id String,
    show_id String,
    episode_number UInt8,
    duration UInt16,
    release_date Date
) ENGINE = MergeTree() 
ORDER BY (show_id, episode_id);

CREATE TABLE IF NOT EXISTS scenes (
    scene_id String,
    episode_id String,
    scene_number UInt8,
    start_time UInt16,
    end_time UInt16
) ENGINE = MergeTree() 
ORDER BY (episode_id, scene_number);

CREATE TABLE IF NOT EXISTS viewing_events (
    event_id UUID,
    viewer_id String,
    episode_id String,
    scene_id String,
    timestamp DateTime,
    watch_duration UInt16,
    device String,
    viewer_type String -- e.g., 'New', 'Returning'
) ENGINE = MergeTree() 
ORDER BY (episode_id, scene_id, timestamp);