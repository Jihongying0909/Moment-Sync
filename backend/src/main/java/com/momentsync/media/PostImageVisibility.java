package com.momentsync.media;

import com.momentsync.post.PostVisibility;
import com.momentsync.web.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

@Component
class PostImageVisibility {
    private final JdbcClient jdbc;

    private final ImageStorage storage;

    PostImageVisibility(JdbcClient jdbc, ImageStorage storage) {
        this.jdbc = jdbc;
        this.storage = storage;
    }

    void requireReadable(String name) {
        // Upload previews remain readable until associated with a post. An image shared by several posts is
        // public if at least one of those posts is public and readable.
        boolean readable = Boolean.TRUE.equals(jdbc.sql("""
                SELECT m.media_url,CASE WHEN
                """ + PostVisibility.PUBLIC + """
                THEN 1 ELSE 0 END AS readable
                FROM post_media m JOIN post p ON p.id=m.post_id
                WHERE m.media_type='IMAGE' AND (m.media_url LIKE :name OR LOCATE('%',m.media_url)>0)
                """).param("name", "%" + name + "%").param("now", PostVisibility.now()).query(rs -> {
                    boolean associated = false;
                    while (rs.next()) {
                        String reference = rs.getString("media_url");
                        if (name.equals(LocalImageReference.name(reference))) {
                            if (rs.getBoolean("readable") && name.equals(storage.localFileName(reference))) return true;
                            associated = true;
                        }
                    }
                    return !associated;
                }));
        if (!readable) throw new ApiException(404, 40401, "图片不存在");
    }
}
