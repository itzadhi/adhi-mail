-- Migration 0002: Seed Permanent Owner itz.adhi206 and Default System Mailbox

-- 1. Insert permanent Owner itz.adhi206
INSERT OR IGNORE INTO users (
    id,
    email,
    username,
    display_name,
    avatar_url,
    role,
    status,
    created_at,
    updated_at
) VALUES (
    'usr_owner_itzadhi206',
    'itz.adhi206@gmail.com',
    'itz.adhi206',
    'Adhi (Owner)',
    '/adhi-logo.png',
    'owner',
    'active',
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
);

-- 2. Insert primary default mailbox adhi@itzadhi.in
INSERT OR IGNORE INTO mailboxes (
    id,
    email,
    name,
    description,
    is_default,
    settings_json,
    created_at,
    updated_at
) VALUES (
    'adhi@itzadhi.in',
    'adhi@itzadhi.in',
    'Adhi',
    'Primary Workspace Mailbox',
    1,
    '{"fromName":"Adhi","avatarUrl":"/adhi-logo.png","theme":"adhi","forwarding":{"enabled":false,"email":""},"signature":{"enabled":false,"text":""},"autoReply":{"enabled":false,"subject":"","message":""}}',
    '2026-01-01T00:00:00.000Z',
    '2026-01-01T00:00:00.000Z'
);

-- 3. Link Owner to primary mailbox with admin permission
INSERT OR IGNORE INTO mailbox_members (
    id,
    mailbox_id,
    user_id,
    permission,
    created_at
) VALUES (
    'mbm_owner_primary',
    'adhi@itzadhi.in',
    'usr_owner_itzadhi206',
    'admin',
    '2026-01-01T00:00:00.000Z'
);

-- 4. Seed system folders for primary mailbox
INSERT OR IGNORE INTO folders (id, mailbox_id, name, slug, is_system, created_at) VALUES
    ('fld_inbox_primary', 'adhi@itzadhi.in', 'Inbox', 'inbox', 1, '2026-01-01T00:00:00.000Z'),
    ('fld_sent_primary', 'adhi@itzadhi.in', 'Sent', 'sent', 1, '2026-01-01T00:00:00.000Z'),
    ('fld_drafts_primary', 'adhi@itzadhi.in', 'Drafts', 'drafts', 1, '2026-01-01T00:00:00.000Z'),
    ('fld_trash_primary', 'adhi@itzadhi.in', 'Trash', 'trash', 1, '2026-01-01T00:00:00.000Z'),
    ('fld_spam_primary', 'adhi@itzadhi.in', 'Spam', 'spam', 1, '2026-01-01T00:00:00.000Z'),
    ('fld_archive_primary', 'adhi@itzadhi.in', 'Archive', 'archive', 1, '2026-01-01T00:00:00.000Z');
