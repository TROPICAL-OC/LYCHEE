// 코드형 플러그인과 본체 사이의 약속. 서버의 ctx와 훅, 화면의 api와 훅입니다.
// 본체의 구현(src/plugins.js, dev/src/screen/plugins/)이 이 모양과 맞는지 npm --prefix dev/lint run types가 검사합니다.
// 여기서 이름을 바꾸거나 빼면 설치된 플러그인이 멈춥니다. 더할 때는 플러그인 저장소의 README(5장)도 함께 고칩니다.
//
// 플러그인을 만들 때 편집기에서 자동 완성을 쓰려면:
//   server.js   /** @type {import('<리치 폴더>/types/plugin').ServerPlugin} */ export default { … }
//   client.js   맨 위에 /// <reference path="<리치 폴더>/types/plugin-client.d.ts" />
import type { AuId, Media, Post, PostEvent, PostId } from './post';

type Awaitable<T> = T | Promise<T>;

// ═════════ 서버 ═════════

/** ctx.fetch가 돌려주는 것. 닿지 못했으면 ok가 false, status가 0 */
export interface FetchResult { ok: boolean; status: number; url: string; type: string; text: string }

/** 연표에 올라가는 타래 하나 */
export interface ThreadEvent extends PostEvent {
  postId: PostId;
  au: AuId;
  /** 타래에 글을 쓴 멤버(봇·NPC 빼고) */
  members: number[];
  excerpt: string;
  at: number;
}

export interface SendForm {
  to?: number;
  content: string;
  replyTo?: PostId;
  au?: AuId;
  npc?: { id: number } | null;
  /** 0이면 바로, 시각이면 그때까지 숨겼다가 */
  at?: number;
  data?: any;
  memo?: any;
  notice?: string;
  page?: string;
}

/** ctx.send로 맡겼고 아직 올라가지 않은 글 */
export interface SentItem {
  id: number;
  at: number;
  createdAt: number;
  state: string;
  error: string;
  au: AuId;
  replyTo: PostId;
  to: number;
  content: string;
  npc: any;
  data: any;
  memo: any;
}

/** 플러그인 전용 저장소. 이름은 100자, 값은 JSON으로 32KB까지 */
export interface PluginKv {
  get(name: string): Promise<any>;
  getMany(names: string[]): Promise<Record<string, any>>;
  put(name: string, value: any): Promise<void>;
  del(name: string): Promise<void>;
  list(prefix?: string): Promise<string[]>;
}

/** 공개 파일(이미지만) */
export interface PluginFiles {
  /** 돌려주는 것: 주소 */
  put(name: string, data: string | Uint8Array): Promise<string>;
  del(name: string): Promise<void>;
  url(name: string): string;
  list(): Promise<string[]>;
}

/** 바로 올렸으면 post, 예약했으면 id */
export interface SendResult { post?: Post; id?: number }

/** 서버 훅과 api 함수가 첫 인자로 받는 도구(src/plugins.js의 pluginCtx) */
export interface ServerCtx {
  /** 이 플러그인의 id */
  plugin: string;
  /** 부른 사람. daily와 sharePreview에서는 null */
  me: { id: number; handle: string } | null;
  users: { id: number; handle: string }[];
  now(): number;
  /** 0 이상 n 미만 */
  randInt(n: number): number;
  /** 지운 글은 내용 없이, 볼 수 없는 글은 null */
  post(id: number): Promise<Post | null>;
  /** 형식 3부터 */
  lastPost(postId: PostId): Promise<Post | null>;
  isMine(post: Post): boolean;
  touchPost(id: number): Promise<void>;
  setExt(post: Post, data: any): void;
  kv: PluginKv;
  /** network 권한 */
  fetch(url: string, opts?: { max?: number; headers?: Record<string, string> }): Promise<FetchResult>;
  files: PluginFiles;
  isMember(uid: number): boolean;
  persona(uid: number, au: AuId): Promise<{ displayName: string; handle: string; auName: string } | null>;
  /** notify 권한. 보내기로 했으면 true */
  notify(uid: number, text: string, opts?: { page?: string; au?: AuId; id?: string | number }): boolean;
  /** send 권한 */
  send(form: SendForm): Promise<SendResult>;
  sent(): Promise<SentItem[]>;
  unsend(id: number): Promise<boolean>;
  aus(): Promise<{ id: AuId; name: string; view: string }[]>;
  auOk(au: AuId): Promise<boolean>;
  threadEvents(au: AuId | 'all', opts?: { places?: boolean }): Promise<ThreadEvent[]>;
  touch(): Promise<void>;
  // 형식 2부터
  auArg(au: unknown): Promise<AuId>;
  newId(): string;
  line(v: unknown, max: number): string;
  text(v: unknown, max: number): string;
  imageUrl(v: unknown, what?: string): string;
}

export interface BotCommand {
  pattern: RegExp;
  /** 답할 한 줄. ''이면 답하지 않음 */
  run(match: RegExpExecArray, tools: { randInt(n: number): number; state: any }): string;
}

export interface BotInfo { userId: number; au: AuId; text: string; postId: PostId; rootId: PostId; replyToId: PostId }

export interface ShareInfo {
  url: string;
  siteUrl: string;
  siteTitle: string;
  post: { id: number; userId: number; au: AuId; cw: string; text: string; createdAt: number; editedAt: number; media: { url: string; width: number; height: number; alt: string }[] };
  author: { displayName: string; handle: string; avatarUrl: string; color: string };
  auName: string;
}

export interface SharePreview {
  title?: string;
  description?: string;
  image?: string | { url: string; width?: number; height?: number; alt?: string } | null;
  large?: boolean;
}

/** 본체가 부르는 훅. 시간제한과 오류 처리는 src/plugins.js의 runHook */
export interface ServerHooks {
  decoratePosts(ctx: ServerCtx, posts: Post[]): Awaitable<void>;
  sharePreview(ctx: ServerCtx, info: ShareInfo): Awaitable<SharePreview | null | undefined>;
  daily(ctx: ServerCtx): Awaitable<void>;
  /** 돌려준 값이 botCommands[].run의 state */
  botPrepare(ctx: ServerCtx, info: BotInfo): Awaitable<any>;
  botCommit(ctx: ServerCtx, state: any): Awaitable<void>;
}

/** server.js가 내보내는 것 */
export interface ServerPlugin extends Partial<ServerHooks> {
  /** 화면의 api.call('이름', …)이 부르는 함수 */
  api?: Record<string, (ctx: ServerCtx, ...args: any[]) => any>;
  botCommands?: BotCommand[];
}

// ═════════ 화면 ═════════

/** 사람(또는 NPC·봇)의 모습 */
export interface Person { id: number; handle: string; displayName: string; avatarUrl: string; color: string }

export interface PageParams { au: AuId | null; id: string }

/** 이 플러그인 화면에 다른 플러그인이 더하는 칸 */
export interface ExtensionHook { render?(box: HTMLElement, ctx: any): any; [name: string]: any }

export type PostAction = 'reply' | 'thread' | 'edit' | 'delete' | 'share' | 'jump';

/** lychee.plugin(id, api => …)의 api(dev/src/screen/plugins/api.js의 pluginApi) */
export type ClientApi = ClientCoreApi & ClientPostApi;

export interface ClientCoreApi {
  id: string;
  /** 서버 코드의 api.<이름>을 부름 */
  call(fn: string, ...args: any[]): Promise<any>;
  esc(s: unknown): string;
  renderText(s: string): string;
  user(id: number): any;
  me(): { id: number; handle: string } | null;
  post(id: number): Post | null;
  postText(post: Post): { cw: string; text: string };
  mediaUrl(m: Media): string;
  applyPost(post: { id: number; ext?: Record<string, any>; [k: string]: any }): void;
  addPost(post: Post): void;
  npcs(au: AuId): { id: number; name: string; handle: string; avatarUrl: string; color: string }[];
  maxPost(): number;
  toast(msg: string): void;
  confirm(msg: string, ok?: string): Promise<boolean>;
  aus(): { id: AuId; name: string; chat: boolean; view: string }[];
  auName(au: AuId): string;
  members(): Person[];
  persona(uid: number, au: AuId): Person;
  avatarHTML(uid: number, au: AuId, size?: 'xs' | 'sm' | 'lg'): string;
  go(page: string, params?: { au?: AuId | null; id?: string | number } | null, opts?: { replace?: boolean }): void;
  back(): void;
  openProfile(uid: number, au?: AuId | null, tab?: string): void;
  setTitle(title: string): void;
  openModal(html: string, onOpen?: (box: HTMLElement) => void, onClose?: () => void): void;
  closeModal(): void;
  modalHead(title: string): string;
  emptyHTML(title: string, sub?: string): string;
  errMsg(e: unknown): string;
  uploadImage(file: File, opt?: UploadOptions): Promise<string>;
  loadImage(url: string): Promise<HTMLImageElement | null>;
  download(name: string, data: string | Blob, mime?: string): void;
  extensions(name: string): { id: string; hook: ExtensionHook }[];
  renderExtensions(name: string, box: HTMLElement, ctx: any): Promise<{ id: string; result: any }[]>;
  updateMenu(): void;
  siteTitle(): string;
  /** 형식 4부터 */
  shareImage(post: Post, opt?: { text?: string; action?: ShareAction }): void;
  shareImageCard(o: any): Promise<{ cv: HTMLCanvasElement; cut: boolean }>;
  fonts(): { key: string; name: string; added: boolean }[];
  useFont(key: string): string;
  openFonts(): void;
  setPostEvent(postId: PostId, event: Partial<PostEvent> | false): Promise<Post>;
  importPosts(meta: ImportMeta, posts: ImportPost[], onProgress?: (sent: number, total: number) => void): Promise<{ added: number; skipped: number }>;
  openPost(id: number): void;
  likesOn(): boolean;
  like(id: number, on?: boolean): Promise<number[] | null>;
  bot(): { handle: string; name: string };
  composerAu(textarea: HTMLTextAreaElement): AuId;
}

/** api 중 글 그리기·다루기와 화면 만들기(pluginPostApi) */
export interface ClientPostApi {
  splitCw(post: Post): { cw: string; body: string };
  relTime(ts: number): string;
  fullTime(ts: number): string;
  thumbUrl(m: Media): string;
  openMedia(postId: PostId, index?: number): void;
  cwOpen(postId: PostId): boolean;
  setCwOpen(postId: PostId, on: boolean): void;
  isMine(post: Post): boolean;
  canDelete(post: Post): boolean;
  isBookmarked(postId: PostId): boolean;
  bookmark(postId: PostId): Promise<boolean>;
  postAction(name: PostAction, postId: PostId, opts?: { text?: string }): void;
  threadCount(rootId: PostId): number;
  local: { get(name: string): any; set(name: string, value: any): void };
  // 형식 2부터
  pickAu(params: { au?: AuId | null } | null | undefined): AuId;
  auOptions(current: AuId | 'all' | string | null, withAll?: boolean): string;
  onSubmit(form: HTMLFormElement, work: (fields: any) => any): void;
  formError(msg: string, field?: HTMLElement): Error & { field?: HTMLElement };
  onUpload(input: HTMLInputElement, opt: UploadOptions | undefined, done: (url: string) => void): void;
  /** 비었으면 0, 알 수 없으면 -1 */
  postId(v: unknown): number;
}

export interface UploadOptions { max?: number; kind?: 'avatar' | 'header' | 'background' }
export interface ShareAction { key?: string; label: string; title?: string; disabled?: boolean; run(canvas: HTMLCanvasElement, look: any): any }
export interface ImportMeta { actorUri: string; src?: string; au?: AuId; gap?: number }
export interface ImportPost {
  uri: string;
  createdAt: number;
  content: string;
  cw?: string;
  visibility?: 'public' | 'unlisted' | 'private' | 'direct';
  mentions?: string[];
  replyUri?: string;
  channel?: string;
}

export interface PluginPage {
  title?: string | ((params: PageParams) => string);
  render(box: HTMLElement, params: PageParams): any;
  refresh?(box: HTMLElement, params: PageParams): any;
  profile?: boolean;
}

export interface ThreadInfo { au: AuId; rootId: PostId; focusId: PostId; replyTo: PostId }

/** 구분 보기 방식 */
export interface Skin {
  id: string;
  name: string;
  desc?: string;
  card?(post: Post, info: { au: AuId; showAu: boolean }): string | { html: string; cls?: string };
  thread?(posts: Post[], info: ThreadInfo): string;
  composer?: { placeholder?: string; submit?: string };
  write?: {
    label?: string;
    replyLabel?: string;
    /** 형식 3부터. 참이면 이 타래는 보통 입력칸을 씀 */
    inline?(posts: Post[]): boolean;
    open(o: { au: AuId; replyTo: PostId; rootId: PostId; text: string }): void;
  };
}

/** 화면 코드의 setup이 돌려주는 것 */
export interface ClientHooks {
  composerTools?: { label: string; title?: string; insert?: string; onClick?(textarea: HTMLTextAreaElement): void }[];
  postExtra?(post: Post): string;
  actions?: Record<string, (el: HTMLElement, post: Post | null) => any>;
  settings?: { render(box: HTMLElement): void };
  share?: {
    render?(box: HTMLElement, ctx: ShareCtx): any;
    section?(box: HTMLElement, ctx: ShareCtx): any;
  };
  pages?: Record<string, PluginPage>;
  menu?: { page: string; label: string; icon?: string; desc?: string; badge?(): number }[];
  auLinks?: { page: string; label: string }[];
  profileButtons?: {
    page?: string;
    label: string;
    icon?: string;
    run?(o: { au: AuId; id: string }): any;
    show?(o: { uid: number; au: AuId | null; mine: boolean }): boolean;
  }[];
  profileTabs?: { id: string; label: string; render(box: HTMLElement, o: { uid: number; au: AuId | null }): any }[];
  /** 자료가 바뀜. 사이트를 연 직후에는 { start: true } */
  onChange?(info: { start?: boolean }): any;
  skins?: Skin[];
  extends?: Record<string, Record<string, ExtensionHook>>;
}

export interface ShareCtx { post: Post; mine: boolean; change: 'on' | 'off' | '' }

export type Setup = (api: ClientApi) => ClientHooks;

/** 본체가 들고 있는 플러그인 하나(dev/src/screen/plugins/) */
export interface ClientPlugin { id: string; hooks: ClientHooks; setup: Setup | null }
