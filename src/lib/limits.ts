/** 프로젝트 이름 글자 수. 화면 안내와 서버 검사가 같은 값을 봐야 "저장했는데 안 바뀌는" 일이 없다. */
export const SPACE_NAME_MAX = 80;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 주소에 적힌 id가 uuid 모양인지 본다. 아니면 DB가 형식 오류로 500을 낸다. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
