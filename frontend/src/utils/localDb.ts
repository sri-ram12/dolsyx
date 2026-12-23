import { openDB, IDBPDatabase } from "idb";

const DB_NAME = "dolsyx_local_store";
const DB_VERSION = 1;

interface DolsyxDBSchema {
  chats: {
    key: string;
    value: {
      key: string;
      userId: string;
      chatId: string;
      updatedAt: number;
      data: any;
    };
    indexes: {
      "by-user": string;
    };
  };
  messages: {
    key: string;
    value: {
      key: string;
      userId: string;
      conversationId: string;
      messageId: string;
      createdAt: number;
      data: any;
    };
    indexes: {
      "by-conv": [string, string];
    };
  };
}

let dbPromise: Promise<IDBPDatabase<DolsyxDBSchema>> | null = null;

async function getDb(): Promise<IDBPDatabase<DolsyxDBSchema> | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  if (!dbPromise) {
    dbPromise = openDB<DolsyxDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("chats")) {
          const chatStore = db.createObjectStore("chats", { keyPath: "key" });
          chatStore.createIndex("by-user", "userId");
        }
        if (!db.objectStoreNames.contains("messages")) {
          const msgStore = db.createObjectStore("messages", { keyPath: "key" });
          msgStore.createIndex("by-conv", ["userId", "conversationId"]);
        }
      },
    }).catch(() => null as any);
  }
  return dbPromise;
}

/**
 * Loads locally persisted chat list for the current user from IndexedDB.
 */
export async function getLocalChats(userId: string): Promise<any[]> {
  if (!userId) return [];
  try {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.getAllFromIndex("chats", "by-user", userId);
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    return rows.map((r) => r.data);
  } catch {
    return [];
  }
}

/**
 * Persists chat summaries locally so chat lists survive server relay purging & offline refreshes.
 */
export async function saveLocalChats(userId: string, chats: any[]): Promise<void> {
  if (!userId || !Array.isArray(chats) || chats.length === 0) return;
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction("chats", "readwrite");
    const store = tx.objectStore("chats");
    for (const chat of chats) {
      if (!chat?.id) continue;
      await store.put({
        key: `${userId}:${chat.id}`,
        userId,
        chatId: chat.id,
        updatedAt: new Date(chat.updatedAt || Date.now()).getTime(),
        data: chat,
      });
    }
    await tx.done;
  } catch {}
}

/**
 * Loads decrypted local chat history for a conversation in chronological order.
 */
export async function getLocalMessages(userId: string, conversationId: string): Promise<any[]> {
  if (!userId || !conversationId) return [];
  try {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.getAllFromIndex("messages", "by-conv", [userId, conversationId]);
    rows.sort((a, b) => a.createdAt - b.createdAt);
    return rows.map((r) => r.data);
  } catch {
    return [];
  }
}

/**
 * Saves non-temp confirmed messages into IndexedDB for persistent WhatsApp-style client history.
 */
export async function saveLocalMessages(
  userId: string,
  conversationId: string,
  messages: any[]
): Promise<void> {
  if (!userId || !conversationId || !Array.isArray(messages) || messages.length === 0) return;
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction("messages", "readwrite");
    const store = tx.objectStore("messages");
    for (const msg of messages) {
      if (!msg?.id || msg.id.startsWith("temp-") || msg.id.startsWith("temp_")) continue;
      await store.put({
        key: `${userId}:${msg.id}`,
        userId,
        conversationId,
        messageId: msg.id,
        createdAt: new Date(msg.createdAt || Date.now()).getTime(),
        data: msg,
      });
    }
    await tx.done;
  } catch {}
}

/**
 * Removes a single message from IndexedDB (e.g. Delete for me or Delete for everyone).
 */
export async function deleteLocalMessage(userId: string, messageId: string): Promise<void> {
  if (!userId || !messageId) return;
  try {
    const db = await getDb();
    if (!db) return;
    await db.delete("messages", `${userId}:${messageId}`);
  } catch {}
}

/**
 * Clears all cached messages for a conversation in IndexedDB (when user explicitly clears chat).
 */
export async function clearLocalConversation(userId: string, conversationId: string): Promise<void> {
  if (!userId || !conversationId) return;
  try {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction("messages", "readwrite");
    const index = tx.objectStore("messages").index("by-conv");
    const keys = await index.getAllKeys([userId, conversationId]);
    for (const k of keys) {
      await tx.objectStore("messages").delete(k);
    }
    await tx.done;
  } catch {}
}
