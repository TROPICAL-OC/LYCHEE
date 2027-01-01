// 목록 한 쪽: 행을 화면용으로 바꾸고 플러그인 자료를 붙여, 다음 쪽이 있는지와 함께
import { decoratePosts } from '../plugins.js';
import { rowsToPosts } from './row.js';

export function pageSize(c) { return c.conf.pageSize; }
export function isAuArg(au) { return !(au === undefined || au === null || au === '' || au === 'all'); }

export async function page(c, rows) {
  const size = pageSize(c);
  const hasMore = rows.length > size;
  const posts = await decoratePosts(c, await rowsToPosts(c.env, rows.slice(0, size)));
  return { posts, hasMore, cursor: posts.length ? posts[posts.length - 1].id : 0 };
}
