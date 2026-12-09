package com.momentsync.auth;

import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import com.momentsync.web.ApiException;

final class AccountPasswords {
    static final int MAX_BYTES = 72;

    private AccountPasswords() {}

    static void requireValid(String password) {
        if (password == null || password.isBlank() || password.length() > MAX_BYTES || encodedLength(password) > MAX_BYTES) {
            throw ApiException.invalid("密码不能为空且最多 72 个 UTF-8 字节");
        }
    }

    static void requireNew(String password) {
        requireValid(password);
        if (password.codePointCount(0, password.length()) < 8) throw ApiException.invalid("新密码至少 8 个字符");
    }

    static int encodedLength(String value) {
        try {
            return StandardCharsets.UTF_8.newEncoder().encode(CharBuffer.wrap(value)).remaining();
        } catch (CharacterCodingException ex) {
            throw ApiException.invalid("密码含无效的 Unicode 字符");
        }
    }
}
