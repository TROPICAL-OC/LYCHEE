// 글 데이터의 모양. 서버(src/posts/)가 만들어 화면(dev/src/screen/)과 플러그인이 받습니다.
// 여기를 바꾸면 npm --prefix dev/lint run types가 어긋난 곳을 알려 줍니다.

/**
 * 글 번호와 구분 번호. 둘 다 숫자라서 이름표를 붙여 두고, 자리를 바꿔 넣으면 타입 검사가 알려 주게 합니다.
 * 이름표는 타입에만 있고 실제 값은 그냥 숫자입니다(보통 숫자는 그대로 넣을 수 있음)
 */
export type PostId = number & { __kind?: 'post' };
export type AuId = number & { __kind?: 'au' };

/** 글에 붙은 사진. u: https 주소 또는 'r2:…'(화면은 mediaUrl로 바꿔 씀) */
export interface Media {
  u: string;
  w?: number;
  h?: number;
  /** 설명(대체 글자) */
  a?: string;
}

/** 타래 첫 글의 장소·날짜 */
export interface PostEvent {
  title: string;
  place: string;
  era: string;
  year: number | null;
  /** 0이면 적지 않음 */
  month: number;
  day: number;
}

/** NPC로 쓴 글의 NPC. id가 0이면 이번 글만 쓴 이름이라 이름·사진·색이 함께 옵니다 */
export interface PostNpc {
  id: number;
  name?: string;
  avatarUrl?: string;
  color?: string;
  /** 받는 사람이 쓴 글 */
  mine?: boolean;
}

/** 플러그인이 글에 붙인 자료(post.ext.<플러그인 id>). 그 플러그인이 정한 모양 */
export type PostExt = Record<string, any>;

/** 화면으로 보내는 글 하나 */
export interface Post {
  id: PostId;
  /** 쓴 멤버. NPC 글은 음수 */
  userId: number;
  content: string;
  /** 밀리초 */
  createdAt: number;
  /** 답글을 단 글. 타래 첫 글이면 0 */
  replyToId: PostId;
  /** 타래 첫 글. 첫 글이면 자기 번호 */
  rootId: PostId;
  mentions: number[];
  /** 고치지 않았으면 0 */
  editedAt: number;
  /** 지운 글은 내용이 비어 있음 */
  deleted: boolean;
  /** 구분. 0은 기본 구분 */
  au: AuId;
  cw: string;
  /** 공개 링크가 켜져 있는지와 그 열쇠 */
  pub: boolean;
  pubKey: string;
  // 아래는 있을 때만
  media?: Media[];
  likes?: number[];
  npc?: PostNpc;
  event?: PostEvent;
  ext?: PostExt;
  /** 이 글을 올린 플러그인 */
  sentBy?: string;
  /** 둘만 보는 글 */
  priv?: boolean;
  /** 가져온 글 */
  imported?: boolean;
  sourceUri?: string;
  /** 원글을 가져오지 않은 답글 */
  orphan?: boolean;
  inFeed?: boolean;
  offHome?: boolean;
  direct?: boolean;
  /** 방금 쓴 글에 봇이 단 답글 */
  bot?: Post;
  /** 아직 올리는 중(화면에만) */
  pending?: boolean;
}

/** posts 표의 한 행(migrations/0001_init.sql). 값이 암호문인 칸은 string */
export interface PostRow {
  id: number;
  user_id: number;
  content: string;
  created_at: number;
  reply_to: number;
  root_id: number;
  mentions: string;
  edited_at: number;
  deleted: number;
  au: number;
  cw: string;
  pub: number;
  rev: number;
  crev: number;
  imported: number;
  source_uri: string | null;
  source_reply: string | null;
  source_mentions: string | null;
  visibility: string | null;
  source_enc: string | null;
  media: string;
  likes: string;
  npc: number;
  npc_enc: string | null;
  event: string;
  npc_to: string;
  priv_to: string;
  plug: string;
  /** OFF_HOME_SQL을 함께 읽었을 때만 */
  off_home?: number;
}

/** 올리는 중인 글(화면에만 있음, dev/src/screen/compose/send.js). 서버가 답하면 진짜 글로 바뀝니다 */
export interface TempPost extends Omit<Post, 'media'> {
  /** 올리기 전에는 주소(u) 대신 미리 보기(preview) */
  media?: (Partial<Media> & { preview?: string })[];
  pending: true;
  /** 다시 보내도 한 번만 올라가게 붙이는 표 */
  nonce?: string;
  uid?: number;
  npcPick?: import('./server').NpcPick;
  /** 아직 올리는 중인 사진 */
  mediaItems?: any[];
  /** 쓰던 입력칸 */
  ctx?: any;
  saved?: boolean;
  sending?: boolean;
  waiting?: boolean;
  keeping?: Promise<any> | null;
}
