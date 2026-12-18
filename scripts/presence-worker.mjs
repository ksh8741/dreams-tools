import fs from "node:fs";
import path from "node:path";

const STATUS_API = process.env.STATUS_API || "https://vercel.app";
const STREAMERS = ["streamer1", "streamer2", "streamer3"];
const LOG_FILE = path.resolve("data/presence-events.jsonl");
const QUIT_GRACE_MS = 20_000; // 새로고침·앱 전환 오탐 방지용 유예 시간

fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });

const workers = new Map(); // streamerId -> { stop: () => void }
const pendingQuits = new Map(); // `${streamerId}:${userId}` -> Timeout

function writeEvent(event) {
  fs.appendFileSync(LOG_FILE, `${JSON.stringify(event)}\n`, "utf8");
}

function handlePresence(streamerId, type, userId) {
  const key = `${streamerId}:${userId}`;

  if (type === "JOIN") {
    const timer = pendingQuits.get(key);
    if (timer) {
      clearTimeout(timer);
      pendingQuits.delete(key);
      return; // 짧은 재입장은 무시
    }
    writeEvent({ ts: Date.now(), streamerId, type: "JOIN", userId });
    return;
  }

  if (type === "QUIT" && !pendingQuits.has(key)) {
    const timer = setTimeout(() => {
      pendingQuits.delete(key);
      writeEvent({ ts: Date.now(), streamerId, type: "QUIT", userId });
    }, QUIT_GRACE_MS);
    pendingQuits.set(key, timer);
  }
}

function startRoomWorker(streamerId, liveInfo) {
  let stopped = false;

  // 여기에서 liveInfo의 채팅 서버 주소로 웹소켓을 열고,
  // 주기적 PING 유지 및 입장·퇴장 패킷 파싱 시 handlePresence() 호출
  const timer = setInterval(() => {
    if (stopped) clearInterval(timer);
  }, 30_000);

  return {
    stop() {
      stopped = true;
      clearInterval(timer);
    },
  };
}

async function syncRooms() {
  for (const streamerId of STREAMERS) {
    try {
      const res = await fetch(`${STATUS_API}?id=${encodeURIComponent(streamerId)}`);
      const info = await res.json();
      const isLive = Boolean(info?.isLive); // 기존 soop-live-status.js 응답 키에 맞게 조정

      if (isLive && !workers.has(streamerId)) {
        workers.set(streamerId, startRoomWorker(streamerId, info));
      } else if (!isLive && workers.has(streamerId)) {
        workers.get(streamerId).stop();
        workers.delete(streamerId);
      }
    } catch (err) {
      console.error(`[${streamerId}] 상태 조회 실패:`, err.message);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

syncRooms();
setInterval(syncRooms, 45_000);
