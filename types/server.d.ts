// 화면이 부르는 서버 함수(/api)의 모양. 지금은 글을 쓰고 고치고 지우고 읽는 것만 있습니다.
// 여기 있는 함수는 서버의 구현(src/posts/)과 화면의 호출(call)이 모두 이 모양과 맞는지 검사합니다.
import type { AuId, Media, Post, PostEvent, PostId } from './post';

/** 서버가 요청 하나를 처리하는 동안 들고 다니는 것(src/context.js) */
export interface Ctx {
  env: any;
  ctx: any;
  req: any;
  conf: any;
  rev: number;
  newPost: any;
  me: any;
  users: any;
  extra: any[];
  auth(token: string, extra?: any): Promise<any>;
  changed(rev: number, extra?: { newPost?: any }): void;
  asAdmin?: boolean;
  adminHash?: string;
  tokenHash?: string;
}

/** 글을 쓸 때 고른 NPC: 함께 쓰는 NPC의 번호, 또는 이번 글만 쓰는 이름 */
export type NpcPick = { id: number } | { id?: 0; name: string; avatarUrl?: string; color?: string };

/** 글을 올리는 사람. token(로그인) 또는 uid(예약 글·플러그인) */
export interface PostAuthor {
  token?: string;
  /** 같은 글이 두 번 올라가지 않게 브라우저가 붙인 표 */
  nonce?: string;
  uid?: number;
  /** 예약 글에 붙여 둔 사진의 번호(-예약번호) */
  mediaFrom?: number;
  /** 둘만 보는 글의 받는 멤버 */
  to?: number;
  plug?: { id: string; data: any };
  notice?: string;
}

/** 타래 첫 글의 장소·날짜. false면 지우고, 없으면 그대로 둡니다 */
export type EventArg = Partial<PostEvent> | false | null;

export interface ServerApi {
  apiCreatePost(token: string, content: string, replyToId: PostId, au: AuId, cw: string, media?: Media[] | null, npc?: NpcPick | null, event?: EventArg, nonce?: string): Promise<Post>;
  /** media를 보내지 않으면(null) 사진은 그대로 */
  apiEditPost(token: string, postId: PostId, content: string, cw: string, media?: Media[] | null, event?: EventArg): Promise<Post>;
  /** 이미 지운 글이면 번호만 */
  apiDeletePost(token: string, postId: PostId): Promise<Post | { id: number; deleted: true }>;
  apiSetPostEvent(token: string, postId: PostId, event: EventArg): Promise<Post>;
  apiThread(token: string, postId: PostId): Promise<{ rootId: number; focusId: number; posts: Post[]; au: number; note?: { title: string; memo: string } }>;
  /** au가 null이면 모든 구분 */
  apiTimeline(token: string, beforeId: PostId, au?: AuId | null): Promise<{ posts: Post[]; heads: { post: Post; n: number }[]; lastId: number; hasMore: boolean; au?: number }>;
}

/** 서버의 구현: 앞에 Ctx가 붙습니다 */
export type ServerFn<K extends keyof ServerApi> = (c: Ctx, ...args: Parameters<ServerApi[K]>) => ReturnType<ServerApi[K]>;

/** 화면의 call(함수 이름, …인자). ServerApi에 있는 함수는 인자와 결과를 검사하고, 아직 없는 함수는 검사하지 않습니다 */
export type Call = <K extends string>(fn: K, ...args: K extends keyof ServerApi ? Parameters<ServerApi[K]> : any[]) => Promise<K extends keyof ServerApi ? Awaited<ReturnType<ServerApi[K]>> : any>;
