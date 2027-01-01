// 작업용 Durable Object(job.js)를 부르는 손잡이. job.js는 가져오기·예약·검색을 모두 가져다 쓰므로, 부르기만 하는 쪽은 이 파일을 씁니다(순환 참조 방지)
export function jobStub(env) { return env.JOB.get(env.JOB.idFromName('job')); }
export function searchStub(env) { return env.JOB.get(env.JOB.idFromName('search')); }
