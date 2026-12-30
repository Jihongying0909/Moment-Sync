package com.momentsync.chat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import javax.imageio.ImageIO;
import com.momentsync.media.ImageStorage;
import com.momentsync.media.MediaAssets;
import com.momentsync.web.ApiException;
import com.momentsync.web.PageRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"moment.auth.secret=test-only-fixed-secret-for-chat-http", "moment.auth.issuer=moment-chat-test"})
@AutoConfigureMockMvc
@Import(ChatHttpIntegrationTest.EventsConfiguration.class)
class ChatHttpIntegrationTest extends ChatIntegrationFixture {
    @Autowired ImageStorage images;
    @Autowired MediaAssets assets;
    @Autowired ChatPostCards postCards;
    @Autowired CommittedEvents events;

    @Test
    void archiveChecksMembershipAndUsesExclusiveCursor() throws Exception {
        long id = direct();
        var first = text(2001,id,"第一条");
        var last = text(2002,id,"第二条");
        String url = path(id)+"/archive?day="+first.createdAt().toLocalDate();
        getAs(2001,url+"&beforeId="+last.id()).andExpect(status().isOk())
            .andExpect(jsonPath("$.data.items.length()").value(1))
            .andExpect(jsonPath("$.data.items[0].id").value(first.id()));
        getAs(2002,url+"&images=true").andExpect(jsonPath("$.data.items.length()").value(0));
        getAs(2003,url).andExpect(status().is4xxClientError());
        getAs(2001,path(id)+"/archive?day=2026-02-30").andExpect(status().isBadRequest());
    }

    @Test
    void httpCreatesAndReusesDirectWithBoundedListPeerAndMembers() throws Exception {
        var opened = data(postAs(2001, "/api/chats/conversations", "{\"type\":\"DIRECT\",\"userId\":\"2002\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.peer.id").value("2002")));
        long id = opened.path("id").asLong();
        assertThat(conversations.openDirect(2002, 2001).id()).isEqualTo(Long.toString(id));
        getAs(2001, "/api/chats/conversations?pageSize=1").andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.items[0].readOnly").value(false));
        getAs(2001, path(id) + "/members").andExpect(jsonPath("$.data.length()").value(2));
        getAs(2003, "/api/chats/conversations").andExpect(jsonPath("$.data.total").value(0));
        getAs(2001, "/api/chats/conversations?pageSize=51").andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("SELECT direct_key FROM chat_conversation WHERE id=?", String.class, id)).isEqualTo("2001:2002");
    }

    @Test
    void textAndUploadedImagesPersistAndInvalidReferencesNeverFetchRemote() throws Exception {
        long conversation = direct();
        var sent = data(postAs(2001, path(conversation) + "/messages", "{\"messageType\":\"TEXT\",\"content\":\"你好😀\",\"senderId\":\"2003\"}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.senderId").value("2001")));
        assertThat(sent.path("id").isTextual()).isTrue();
        assertThat(sent.path("createdAt").asText()).matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}");
        var bytes = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
        String image = images.save(new MockMultipartFile("file", "pic.png", "image/png", bytes.toByteArray()));
        String name = image.substring(image.lastIndexOf('/') + 1);
        assets.register(image, 2003, "IMAGE", false);
        try {
            ChatMessage message = messages.send(2001, conversation, new SendChatMessage("IMAGE", image, null));
            assertThat(message.content()).isEqualTo(image);
            assertThat(messages.send(2002, conversation, new SendChatMessage("IMAGE", image.substring(image.indexOf("/api/files")), null)).content()).isEqualTo(image);
            var downloaded = getAs(2002, "/api/files/images/" + name).andExpect(status().isOk()).andReturn().getResponse();
            assertThat(downloaded.getContentAsByteArray()).isEqualTo(java.nio.file.Files.readAllBytes(images.find(name)));
            jdbc.update("UPDATE media_asset SET purpose='POST' WHERE asset_key=?", name);
            getAs(2002, "/api/files/images/" + name).andExpect(status().isNotFound());
            assertThatThrownBy(() -> messages.send(2001, conversation, new SendChatMessage("IMAGE", image, null)))
                    .isInstanceOfSatisfying(ApiException.class, error -> assertThat(error.code()).isEqualTo(40401));
        } finally {
            jdbc.update("DELETE FROM media_asset WHERE asset_key=?", name);
            java.nio.file.Files.deleteIfExists(images.find(name));
        }
        for (String bad : List.of("javascript:alert(1)", "https://untrusted.example/a.png", "/api/files/images/../a.png", image + "?x=1", "http://localhost:8080.evil/api/files/images/a.png")) {
            assertThatThrownBy(() -> messages.send(2001, conversation, new SendChatMessage("IMAGE", bad, null))).isInstanceOf(ApiException.class);
        }
        assertThat(jdbc.queryForObject("SELECT last_message_at IS NOT NULL FROM chat_conversation WHERE id=?", Boolean.class, conversation)).isTrue();
        assertThat(messages.history(2002, conversation, null, 20).items()).hasSize(3);
    }

    @Test
    void concurrentHttpRetriesCommitOnceAndDoNotMergeDifferentSendersOrConversations() throws Exception {
        long id = direct();
        String path = path(id) + "/messages";
        String body = """
                {"messageType":"TEXT","content":"收到","clientMessageId":"retry-1"}
                """;
        var ids = race(
                () -> data(postAs(2001, path, body).andExpect(status().isOk())).required("id"),
                () -> data(postAs(2001, path, body).andExpect(status().isOk())).required("id"));
        assertThat(ids.get(0)).isEqualTo(ids.get(1));
        assertThat(messages.history(2002, id, null, 20).items()).hasSize(1);
        assertThat(messages.unreadCount(2002)).isOne();

        var reply = data(postAs(2002, path, body).andExpect(status().isOk()));
        var other = data(postAs(2001, path(group(2002L)) + "/messages", body).andExpect(status().isOk()));
        assertThat(List.of(ids.get(0), reply.required("id"), other.required("id"))).doesNotHaveDuplicates();
    }

    @Test
    void rollbackDoesNotConsumeTheSendKey() {
        long id = direct();
        var command = new SendChatMessage("TEXT", "重试", null, "client:txn");
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            messages.send(2001, id, command);
            status.setRollbackOnly();
        });
        assertThat(messages.history(2002, id, null, 20).items()).isEmpty();
        var saved = messages.send(2001, id, command);
        assertThat(messages.send(2001, id, command).id()).isEqualTo(saved.id());
        assertThat(messages.unreadCount(2002)).isOne();
    }

    @Test
    void malformedRetryKeysAreRejectedAndUnkeyedSendsRemainIndependent() throws Exception {
        long id = direct();
        String path = path(id) + "/messages";
        for (String invalid : List.of("", " ", "a".repeat(65), "client:example")) {
            String body = json.writeValueAsString(Map.of(
                    "messageType", "TEXT", "content", "你好", "clientMessageId", invalid));
            postAs(2001, path, body).andExpect(status().isBadRequest());
        }
        String body = """
                {"messageType":"TEXT","content":"你好"}
                """;
        postAs(2001, path, body).andExpect(status().isOk());
        postAs(2001, path, body).andExpect(status().isOk());
        assertThat(messages.unreadCount(2002)).isEqualTo(2);
    }

    @Test
    void readPositionRejectsAmbiguousInputWithoutAdvancing() throws Exception {
        long id = direct();
        var first = text(2001, id, "甲").id();
        var second = text(2001, id, "乙").id();
        for (String body : List.of(
                "{\"lastReadMessageId\":\"%s\",\"lastReadMessageId\":\"%s\"}".formatted(first, second),
                "{\"lastReadMessageId\":\"%s\",\"lastReadMessageId\":\"%s\"}".formatted(second, first))) {
            mvc.perform(put(path(id) + "/messages").header("Authorization", auth(2002))
                    .contentType("application/json").content(body))
                    .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        assertThat(messages.unreadCount(2002)).isEqualTo(2);
    }

    @Test
    void strictJsonIdsTypesEnumsAndUnicodeBounds() throws Exception {
        long conversation = direct();
        for (String body : List.of("[]", "{}", "{\"messageType\":1,\"content\":\"x\"}", "{\"messageType\":\"text\",\"content\":\"x\"}",
                "{\"messageType\":\"TEXT\",\"content\":12}", "{\"messageType\":\"TEXT\",\"content\":\"  \"}",
                "{\"messageType\":\"TEXT\",\"content\":\"x\",\"refPostId\":\"1\"}", "{\"messageType\":\"POST_CARD\",\"refPostId\":1}",
                "{\"messageType\":\"POST_CARD\",\"refPostId\":\"\"}")) {
            postAs(2001, path(conversation) + "/messages", body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(40001));
        }
        for (String body : List.of("{\"type\":\"DIRECT\",\"userId\":2002}", "{\"type\":\"DIRECT\",\"userId\":\"2001\"}", "{\"type\":true}",
                "{\"type\":\"GROUP\",\"name\":\"x\",\"memberIds\":[\"2002\",\"2002\"]}", "{\"type\":\"GROUP\",\"name\":\"x\",\"memberIds\":[]}")) {
            postAs(2001, "/api/chats/conversations", body).andExpect(status().isBadRequest());
        }
        for (String bad : List.of("0", "-1", "01", "9223372036854775808")) getAs(2001, "/api/chats/conversations/" + bad + "/messages").andExpect(status().isBadRequest());
        getAs(2001, path(conversation) + "/messages?beforeId=").andExpect(status().isBadRequest());
        getAs(2001, path(conversation) + "/messages?pageSize=0").andExpect(status().isBadRequest());
        assertThat(text(2001, conversation, "😀".repeat(2000)).content()).hasSize(4000);
        assertThatThrownBy(() -> text(2001, conversation, "😀".repeat(2001))).isInstanceOf(ApiException.class);
    }

    @Test
    void groupManagementSupportsAnyMemberInvitesOwnerControlsAndDeterministicTransfer() throws Exception {
        var response = data(postAs(2001, "/api/chats/conversations", "{\"type\":\"GROUP\",\"name\":\"chat-test-http\",\"memberIds\":[\"2002\",\"2003\"]}").andExpect(status().isOk()));
        long group = response.path("id").asLong();
        assertThat(response.path("ownerId").asText()).isEqualTo("2001");
        postAs(2002, path(group) + "/members", "{\"userIds\":[\"2004\"]}").andExpect(status().isOk());
        mvc.perform(patch(path(group) + "/members").header("Authorization", auth(2002)).contentType("application/json").content("{\"name\":\"no\"}")).andExpect(status().isForbidden());
        mvc.perform(patch(path(group) + "/members").header("Authorization", auth(2001)).contentType("application/json").content("{\"name\":\"chat-test-renamed\"}")).andExpect(status().isOk());
        deleteAs(2002, path(group) + "/members/2003").andExpect(status().isForbidden());
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=2002");
        deleteAs(2001, path(group) + "/members/2002").andExpect(status().isOk());
        getAs(2001, path(group) + "/members").andExpect(jsonPath("$.data.length()").value(3));
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=2003");
        deleteAs(2001, path(group) + "/members").andExpect(status().isOk());
        jdbc.update("UPDATE `user` SET status='ACTIVE' WHERE id=2003");
        assertThat(conversations.get(2003, group).ownerId()).isEqualTo("2003");
        assertThat(members.list(2003, group).stream().filter(member -> member.role().equals("OWNER")).map(member -> member.user().id())).containsExactly("2003");
        members.kick(2003, group, 2004);
        members.leave(2003, group);
        assertThat(jdbc.queryForObject("SELECT owner_id FROM chat_conversation WHERE id=?", Long.class, group)).isNull();
        assertThatThrownBy(() -> messages.history(2004, group, null, 20)).isInstanceOf(ApiException.class);
    }

    @Test
    void disabledOnlyRemainingMemberStillHasConsistentOwnerRole() {
        long group = group(2002L);
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=2002");
        members.leave(2001, group);
        assertThat(jdbc.queryForObject("SELECT owner_id FROM chat_conversation WHERE id=?", Long.class, group)).isEqualTo(2002);
        assertThat(jdbc.queryForObject("SELECT role FROM chat_member WHERE conversation_id=? AND user_id=2002", String.class, group)).isEqualTo("OWNER");
    }

    @Test
    void freshJoinIdempotentInviteAndRejoinEnforceCurrentPeriodHistoryAndReadFloor() {
        long group = group(2002L);
        ChatMessage old = text(2001, group, "before invite");
        members.invite(2002, group, List.of(2003L));
        assertThat(messages.history(2003, group, null, 20).items()).isEmpty();
        assertThat(conversations.get(2003, group).lastMessage()).isNull();
        assertThat(messages.unreadCount(2003)).isZero();
        ChatMessage first = text(2002, group, "first membership");
        members.invite(2001, group, List.of(2003L));
        assertThat(messages.history(2003, group, null, 20).items()).extracting(ChatMessage::id).containsExactly(first.id());
        assertThat(messages.unreadCount(2003)).isEqualTo(1);
        assertThatThrownBy(() -> messages.markRead(2003, group, id(old))).isInstanceOf(ApiException.class);
        members.leave(2003, group);
        text(2001, group, "while away");
        members.invite(2002, group, List.of(2003L));
        assertThat(messages.history(2003, group, null, 20).items()).isEmpty();
        assertThat(messages.delivery(2003, group, id(first))).isEmpty();
        assertThatThrownBy(() -> messages.markRead(2003, group, id(first))).isInstanceOf(ApiException.class);
        ChatMessage latest = text(2001, group, "new period");
        assertThat(messages.history(2003, group, null, 20).items()).extracting(ChatMessage::id).containsExactly(latest.id());
        assertThat(messages.unreadCount(2003)).isEqualTo(1);
    }

    @Test
    void cursorRemainsStableAcrossNewArrivalAndReadPointerIsMonotonicAndScoped() throws Exception {
        long direct = direct();
        ChatMessage first = text(2001, direct, "first");
        ChatMessage second = text(2002, direct, "second");
        ChatMessage third = text(2001, direct, "third");
        var page = data(getAs(2002, path(direct) + "/messages?pageSize=2").andExpect(status().isOk()));
        assertThat(page.path("hasMore").asBoolean()).isTrue();
        assertThat(page.path("items").get(0).path("id").asText()).isEqualTo(third.id());
        assertThat(page.path("nextBeforeId").asText()).isEqualTo(second.id());
        text(2001, direct, "concurrent new arrival");
        var next = messages.history(2002, direct, Long.parseLong(page.path("nextBeforeId").asText()), 2);
        assertThat(next.items()).extracting(ChatMessage::id).containsExactly(first.id());
        assertThat(next.hasMore()).isFalse();
        assertThat(messages.unreadCount(2002)).isEqualTo(3);
        putAs(2002, path(direct) + "/messages", "{\"lastReadMessageId\":\"" + third.id() + "\"}").andExpect(jsonPath("$.data.unreadCount").value(1));
        assertThat(messages.markRead(2002, direct, id(first)).lastReadMessageId()).isEqualTo(third.id());
        long other = group(2003L);
        ChatMessage foreign = text(2001, other, "foreign");
        putAs(2002, path(direct) + "/messages", "{\"lastReadMessageId\":\"" + foreign.id() + "\"}").andExpect(status().isNotFound());
        putAs(2002, path(direct) + "/messages", "{\"lastReadMessageId\":\"999999999\"}").andExpect(status().isNotFound());
        assertThat(conversations.get(2002, direct).unreadCount()).isEqualTo(1);
        assertThat(conversations.get(2001, direct).unreadCount()).isEqualTo(1);
    }

    @Test
    void thirdPartyCannotReadSendManageOrMarkReadAndDirectRejectsGroupOperations() throws Exception {
        long direct = direct();
        ChatMessage sent = text(2001, direct, "private text");
        getAs(2003, path(direct) + "/messages").andExpect(status().isForbidden());
        getAs(2003, path(direct) + "/members").andExpect(status().isForbidden());
        postAs(2003, path(direct) + "/messages", "{\"messageType\":\"TEXT\",\"content\":\"intrusion\"}").andExpect(status().isForbidden());
        postAs(2003, path(direct) + "/members", "{\"userIds\":[\"2004\"]}").andExpect(status().isForbidden());
        putAs(2003, path(direct) + "/messages", "{\"lastReadMessageId\":\"" + sent.id() + "\"}").andExpect(status().isForbidden());
        deleteAs(2003, path(direct) + "/members").andExpect(status().isForbidden());
        postAs(2001, path(direct) + "/members", "{\"userIds\":[\"2003\"]}").andExpect(status().isBadRequest());
        deleteAs(2001, path(direct) + "/members").andExpect(status().isBadRequest());
        deleteAs(2001, path(direct) + "/members/2002").andExpect(status().isBadRequest());
        getAs(2001, "/api/chats/conversations/999999999/messages").andExpect(status().isNotFound());
        assertThat(messages.delivery(2003, direct, id(sent))).isEmpty();
    }

    @Test
    void nonFriendsCanExchangeAtMostOneMessageEachAndRetainHistoryAndReadReceipt() throws Exception {
        social.unfriend(2001, 2002);
        var opened = data(postAs(2001, "/api/chats/conversations", "{\"type\":\"DIRECT\",\"userId\":\"2002\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.friend").value(false))
                .andExpect(jsonPath("$.data.readOnly").value(false))
                .andExpect(jsonPath("$.data.strangerQuotaRemaining").value(1)));
        long direct = opened.path("id").asLong();

        ChatMessage sent = text(2001, direct, "你好，可以请教一下软工大作业吗？");
        assertThat(conversations.get(2001, direct).readOnly()).isTrue();
        assertThat(conversations.get(2001, direct).strangerQuotaRemaining()).isZero();
        postAs(2001, path(direct) + "/messages", "{\"messageType\":\"TEXT\",\"content\":\"第二条被限制\"}").andExpect(status().isForbidden());

        // Peer still has their 1-message reply quota while non-friends
        assertThat(conversations.get(2002, direct).readOnly()).isFalse();
        assertThat(conversations.get(2002, direct).strangerQuotaRemaining()).isEqualTo(1);
        assertThat(messages.delivery(2002, direct, id(sent))).isPresent();
        text(2002, direct, "当然可以，加个好友细聊！");
        assertThat(conversations.get(2002, direct).readOnly()).isTrue();
        postAs(2002, path(direct) + "/messages", "{\"messageType\":\"TEXT\",\"content\":\"对方第二条也被限制\"}").andExpect(status().isForbidden());

        getAs(2002, path(direct) + "/messages").andExpect(jsonPath("$.data.items.length()").value(2));
        assertThat(messages.markRead(2002, direct, id(sent)).unreadCount()).isZero();
        assertThatThrownBy(() -> conversations.createGroup(2001, "chat-test-no", List.of(2002L))).isInstanceOf(ApiException.class);
    }

    @Test
    void disabledAccountsCannotSendReceiveOrBeInvitedButCanBeKicked() throws Exception {
        long group = group(2002L);
        ChatMessage sent = text(2001, group, "message");
        String originalToken = auth(2002);
        jdbc.update("UPDATE `user` SET status='DISABLED' WHERE id=2002");
        mvc.perform(post(path(group) + "/messages").header("Authorization", originalToken).contentType("application/json")
                .content("{\"messageType\":\"TEXT\",\"content\":\"disabled\"}"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40302));
        assertThat(messages.delivery(2002, group, id(sent))).isEmpty();
        assertThatThrownBy(() -> messages.unreadCount(2002)).isInstanceOf(ApiException.class);
        members.kick(2001, group, 2002);
        assertThatThrownBy(() -> members.invite(2001, group, List.of(2002L))).isInstanceOf(ApiException.class);
    }

    @Test
    @Transactional
    void resolvesOnlyVisiblePreviewsAndOnlyPublicCovers() {
        jdbc.update("""
                INSERT INTO post(id,user_id,title,content,visibility,status,unlock_at) VALUES
                (71,2001,'公开','正文','PUBLIC','PUBLISHED',NULL),
                (72,2001,'关系可见','正文','CONNECTIONS','PUBLISHED',NULL),
                (73,2001,'私密','正文','PRIVATE','PUBLISHED',NULL),
                (74,2001,'未解锁','正文','PUBLIC','PUBLISHED','2099-01-01'),
                (75,2001,'已下架','正文','PUBLIC','OFFLINE',NULL)
                """);
        jdbc.update("""
                INSERT INTO post_media(post_id,media_url,sort_order) VALUES
                (71,'/later.jpg',2),(71,'/cover.jpg',1),(72,'/restricted.jpg',0),(73,'/private.jpg',0)
                """);
        // 2002 is a mutual friend, 2003 follows the author, 2004 has only one friendship row.
        jdbc.update("DELETE FROM friendship WHERE user_id=2001 AND friend_id IN (2003,2004,2005)");
        jdbc.update("DELETE FROM friendship WHERE friend_id=2001 AND user_id IN (2003,2005)");
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES(2003,2001),(2001,2005)");
        var ids = List.of(71L, 72L, 73L, 74L, 75L, 76L, 71L);
        var own = postCards.resolve(2001, ids);
        assertThat(own).containsOnlyKeys(71L, 72L, 73L);
        assertThat(own.get(71L).imageUrl()).isEqualTo("/cover.jpg");
        assertThat(own.get(71L).author().id()).isEqualTo("2001");
        assertThat(own.get(72L).imageUrl()).isNull();
        assertThat(own.get(73L).imageUrl()).isNull();
        assertThat(postCards.resolve(2002, ids)).containsOnlyKeys(71L, 72L);
        assertThat(postCards.resolve(2003, ids)).containsOnlyKeys(71L, 72L);
        assertThat(postCards.resolve(2004, ids)).containsOnlyKeys(71L);
        assertThat(postCards.resolve(2005, ids)).containsOnlyKeys(71L);
        assertThat(postCards.resolve(2001, List.of())).isEmpty();
    }

    @Test
    @Transactional
    void groupHistoryAndLastMessageReflectChangesToPostAccess() {
        long group = group(2002L, 2003L);
        jdbc.update("INSERT INTO post(id,user_id,title,content,visibility) VALUES(71,2,'同一条分享','正文','CONNECTIONS')");
        jdbc.update("INSERT INTO user_follow(follower_id,followee_id) VALUES(2001,2),(2002,2)");
        var sent = messages.send(2001, group, new SendChatMessage("POST_CARD", "client snapshot", 71L));
        assertThat(jdbc.queryForObject("SELECT content FROM chat_message WHERE id=?", String.class, id(sent))).isEmpty();
        assertThat(messages.history(2002, group, null, 20).items().get(0).postCard().title()).isEqualTo("同一条分享");
        assertThat(messages.history(2003, group, null, 20).items().get(0).postCard()).isNull();
        jdbc.update("DELETE FROM user_follow WHERE follower_id=2002 AND followee_id=2");
        assertThat(conversations.get(2002, group).lastMessage().postCard()).isNull();
        jdbc.update("UPDATE post SET status='OFFLINE' WHERE id=71");
        assertThat(messages.history(2001, group, null, 20).items().get(0).content()).isEqualTo("帖子暂不可用");
        jdbc.update("DELETE FROM post WHERE id=71");
        assertThat(conversations.get(2001, group).lastMessage().cardAvailable()).isFalse();
    }

    @Test
    void omittedResolverRejectsSendingAndRedactsOldCardsIncludingMissingReferences() {
        var beans = new org.springframework.beans.factory.support.DefaultListableBeanFactory();
        var rendering = new ChatRendering(beans.getBeanProvider(ChatPostCards.class));
        assertThatThrownBy(() -> rendering.requireShareable(2001, 1)).isInstanceOfSatisfying(ApiException.class,
                error -> assertThat(error.code()).isEqualTo(50301));
        var old = new ChatRepository.StoredMessage(1, 1, 2001, "POST_CARD", "old snapshot", null, null);
        assertThat(rendering.render(2002, List.of(old)).get(0).content()).isEqualTo("帖子暂不可用");
    }

    @Test
    @Transactional
    void privateCardsCannotBeSentAndLegacySnapshotsAreRedacted() throws Exception {
        jdbc.update("UPDATE post SET visibility='PRIVATE' WHERE id=1");
        long direct = direct();
        postAs(2001, path(direct) + "/messages", "{\"messageType\":\"POST_CARD\",\"refPostId\":\"1\",\"content\":\"forged title\"}")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value(40301));
        jdbc.update("INSERT INTO chat_message(conversation_id,sender_id,message_type,content,ref_post_id) VALUES(?,2001,'POST_CARD','legacy private title/media',1)", direct);
        getAs(2002, path(direct) + "/messages").andExpect(jsonPath("$.data.items[0].content").value("帖子暂不可用"))
                .andExpect(jsonPath("$.data.items[0].cardAvailable").value(false)).andExpect(jsonPath("$.data.items[0].postCard").isEmpty());
        assertThat(conversations.get(2002, direct).lastMessage().content()).isEqualTo("帖子暂不可用");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM chat_message WHERE conversation_id=?", Long.class, direct)).isEqualTo(1);
    }

    @Test
    void concurrentDirectOpenProducesOneConversationAndTwoMemberships() throws Exception {
        var ids = race(() -> conversations.openDirect(2001, 2002).id(), () -> conversations.openDirect(2002, 2001).id());
        assertThat(ids.get(0)).isEqualTo(ids.get(1));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM chat_conversation WHERE direct_key='2001:2002'", Long.class)).isEqualTo(1);
        assertThat(members.list(2001, Long.parseLong(ids.get(0)))).hasSize(2);
    }

    @Test
    void sendAndKickSerializeWithoutMessagesAfterMembershipRevocation() throws Exception {
        long group = group(2002L);
        var outcomes = race(() -> {
            try { text(2002, group, "racing message"); return 200; }
            catch (ApiException error) { return error.status(); }
        }, () -> { members.kick(2001, group, 2002); return 200; });
        assertThat(outcomes.get(0)).isIn(200, 403);
        assertThat(outcomes.get(1)).isEqualTo(200);
        assertThatThrownBy(() -> text(2002, group, "after kick")).isInstanceOf(ApiException.class);
        assertThat(messages.deliveryRecipients(group)).containsExactly(2001L);
        if (outcomes.get(0) == 200) assertThat(messages.history(2001, group, null, 20).items()).hasSize(1);
        else assertThat(messages.history(2001, group, null, 20).items()).isEmpty();
    }

    @Test
    void messageReadAndMembershipEventsAreAfterCommitAndNeverAfterRollback() {
        long group = group(2002L);
        events.received.clear();
        var tx = new TransactionTemplate(transactions);
        tx.executeWithoutResult(status -> {
            text(2001, group, "rolled back");
            members.invite(2001, group, List.of(2003L));
            assertThat(events.received).isEmpty();
            status.setRollbackOnly();
        });
        assertThat(events.received).isEmpty();
        assertThat(messages.history(2001, group, null, 20).items()).isEmpty();
        assertThat(messages.deliveryRecipients(group)).containsExactly(2001L, 2002L);
        ChatMessage committed = text(2001, group, "committed");
        assertThat(events.received).contains(new ChatMessageCommitted(group, id(committed)), new ChatConversationsChanged(List.of(2001L, 2002L)));
        events.received.clear();
        tx.executeWithoutResult(status -> { messages.markRead(2002, group, id(committed)); status.setRollbackOnly(); });
        assertThat(events.received).isEmpty();
        assertThat(messages.unreadCount(2002)).isEqualTo(1);
        messages.markRead(2002, group, id(committed));
        assertThat(events.received).containsExactly(new ChatReadCommitted(2002));
    }

    @Test
    void groupCapacityRejectsFiftyFirstAndRepeatedInviteDoesNotResetReadPointer() {
        long group = group(2002L);
        ChatMessage sent = text(2001, group, "read me");
        messages.markRead(2002, group, id(sent));
        members.invite(2001, group, List.of(2002L));
        assertThat(messages.unreadCount(2002)).isZero();
        // Fill the bounded roster with owned temporary users; no production IDs or global cleanup.
        List<Long> extra = new ArrayList<>();
        try {
            for (long id = 2101; id <= 2148; id++) {
                extra.add(id);
                int updated = jdbc.update("UPDATE `user` SET status='ACTIVE',role='USER' WHERE id=? AND username=?", id, "chat-capacity-" + id);
                if (updated == 0) {
                    jdbc.update("INSERT INTO `user`(id,username,password_hash,nickname,role,status) VALUES (?,?,'test','容量同学','USER','ACTIVE')", id, "chat-capacity-" + id);
                }
                jdbc.update("INSERT INTO chat_member(conversation_id,user_id,role) VALUES(?,?,'MEMBER')", group, id);
            }
            assertThat(members.list(2001, group)).hasSize(50);
            assertThatThrownBy(() -> members.invite(2001, group, List.of(2003L))).isInstanceOf(ApiException.class);
            members.invite(2001, group, List.of(2002L));
        } finally {
            for (long id : extra) {
                jdbc.update("DELETE FROM chat_member WHERE conversation_id=? AND user_id=?", group, id);
                jdbc.update("DELETE FROM `user` WHERE id=? AND username=?", id, "chat-capacity-" + id);
            }
        }
    }

    static class CommittedEvents {
        final List<Object> received = new CopyOnWriteArrayList<>();
        @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
        public void message(ChatMessageCommitted event) { received.add(event); }
        @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
        public void read(ChatReadCommitted event) { received.add(event); }
        @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
        public void conversations(ChatConversationsChanged event) { received.add(event); }
    }

    @TestConfiguration
    static class EventsConfiguration {
        @Bean CommittedEvents chatCommittedEvents() { return new CommittedEvents(); }
    }
}
