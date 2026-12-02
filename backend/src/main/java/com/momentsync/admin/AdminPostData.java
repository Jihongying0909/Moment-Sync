package com.momentsync.admin;

final class AdminPostData {
    private static final String HAS_VIDEO =
            "EXISTS (SELECT 1 FROM post_media m WHERE m.post_id=p.id AND m.media_type='VIDEO')";
    private static final String HAS_IMAGE =
            "EXISTS (SELECT 1 FROM post_media m WHERE m.post_id=p.id AND m.media_type='IMAGE')";

    static final String MEDIA_TYPE = "CASE WHEN " + HAS_VIDEO + " THEN 'VIDEO' WHEN "
            + HAS_IMAGE + " THEN 'IMAGE' ELSE 'TEXT' END";

    private AdminPostData() {}
}
