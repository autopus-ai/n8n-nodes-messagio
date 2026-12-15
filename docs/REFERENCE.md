# n8n-nodes-messagio

[설치 안내 · Installation](../README.md)

메시지오 고객 API용 n8n 커뮤니티 노드입니다.
An n8n community node for the Messagio customer API.

## 한국어

### 자격 증명 (Messagio API)

| 필드 | 설명 |
| --- | --- |
| API Key | 고객 API 키. 멤버 세션이나 브리지 자격 증명은 사용하지 마세요. |
| Public Base URL | 발신번호·지갑 조회를 제공하는 https 오리진 |
| Composition Base URL | 메시지 미리보기·발송·상태·검색을 제공하는 https 오리진 |

두 오리진은 서로 다른 리스너이며 어느 쪽도 기본값이나 추정값을 쓰지 않습니다. 경로·쿼리가 붙은 URL은
거부하고 리다이렉트를 따라가지 않으므로 키가 설정하지 않은 호스트로 전송되지 않습니다. 자격 증명 테스트는
`GET /v1/senders?limit=1`(공개 오리진)만 확인하므로 Composition Base URL은 첫 실행에서 확인됩니다.

### 작업

| 리소스 | 작업 | 요청 |
| --- | --- | --- |
| Message | Preview | `POST /v1/messages/preview` (composition) |
| Message | Send | `POST /v1/messages` + `Idempotency-Key` (composition) |
| Message | Get | `GET /v1/messages/{id}` (composition) |
| Messages | Search | `GET /v1/messages/search` (composition, 한 페이지) |
| Sender | List | `GET /v1/senders` (public, 기본값: 승인된 발신번호만) |
| Wallet | Get Balance | `GET /v1/wallet/balance` (public) |
| Customer Event | Track | `POST /v1/track` (ingest, 이벤트 자격 증명) |
| Customer Event | Identify | `POST /v1/identify` (ingest, 이벤트 자격 증명) |

### 광고 발송 필드

Preview·Send의 **Additional Fields**에 광고 전용 필드 세 개가 있습니다. Classification이 Advertisement일 때만
쓸 수 있고, Transactional에서 넣으면 요청을 보내기 전에 거절합니다(서버도 `validation_failed`로 거절합니다).
추가하지 않으면 본문에 넣지 않으므로 서버 기본값이 적용됩니다.

| 필드 | 값 | 설명 |
| --- | --- | --- |
| Advertising Compose (`ad_compose`) | `auto`, `manual` | `auto`는 (광고) 표기·발신자명·무료거부 080 문구를 넣습니다(SMS가 LMS로 바뀔 수 있음). `manual`은 넣지 않고, 본문에 없으면 거절합니다. |
| Advertising Sender Name (`ad_sender_name`) | 1-20자, 최대 60바이트, 한 줄 | 워크스페이스 표시 이름 대신 이 발송에 쓸 발신자명. URL·전화번호는 서버가 거절합니다. |
| Night Policy (`night_policy`) | `defer`, `refuse`, `allow` | 20:50-08:01 KST 야간 시간대의 즉시 발송 처리 방식 |

### 고객 이벤트 (CRM)

Customer Event 리소스는 별도 자격 증명 **Messagio Event Ingest API**(비밀 이벤트 키 `msk_ev_…`, Ingest
Base URL)를 사용합니다. 고객 API 키로는 이벤트를 쓸 수 없고, 이벤트 키로는 발송할 수 없습니다. 이 경로는
쓰기 전용이라 자격 증명 테스트가 없습니다(테스트 호출이 이벤트를 기록하기 때문).

- **Event ID**를 비우면 `n8n-<실행 ID>-<노드 ID>-<아이템 인덱스>`를 씁니다. 노드 ID가 들어가므로 한 워크플로에
  이벤트 노드가 여럿이어도 겹치지 않습니다. 노드 ID가 없으면 노드 이름의 해시를 씁니다.
- 서버는 같은 ID·같은 본문을 중복(duplicate)으로 세고, 같은 ID·다른 본문은 `event_id_conflict`(409)로
  거절합니다. n8n은 노드에 실행 시작 시각을 제공하지 않으므로, Event ID를 비우면 **Timestamp가 필수**입니다
  (원본 이벤트 시각을 매핑). 그래야 재시도가 같은 본문을 다시 보냅니다. Event ID를 직접 지정하면 Timestamp를
  비웠을 때 현재 시각을 씁니다.
- 마케팅 동의 GRANTED는 고객 시스템이 동의 증빙을 보관할 때만 기록하세요.

- **멱등 키**: Send의 Idempotency Key를 비우면 `n8n-<실행 ID>-<아이템 인덱스>`를 사용합니다. 같은 실행을
  다시 돌리면 재전송 대신 재생(replay)되지만, 워크플로를 *새 실행*으로 재시도하면 키가 달라집니다. 중복
  발송이 문제가 되는 경우 주문 번호 같은 업무 키를 직접 매핑하세요.
- 발송 후 네트워크 오류나 5xx는 서버가 거절했다는 뜻이 아닙니다. **같은 키**로만 재시도하세요.
- 검색은 UTC 시각 문자열(`2026-09-01T00:00:00Z`)과 최대 31일 구간을 요구합니다. 자동 페이지 순회는 없으며
  `next_after_id`를 다음 실행의 After ID로 넘기세요(같은 필터·limit 유지). 결과를 아이템으로 나누려면
  Split Out 노드를 사용하세요.
- 승인됨 필터는 서버가 계산한 `effective_state`로 현재 페이지만 거릅니다. `next_cursor`는 필터 전 페이지 기준입니다.
- TEST 모드는 무료 발송이나 잔액 홀드 없음을 보장하지 않습니다. 202 수락은 전달 확인이 아닙니다.
- 오류 메시지는 HTTP 상태와 안정적인 오류 코드만 표시하고 서버 원문 메시지는 버립니다.

## English

### Credential (Messagio API)

Provide the customer **API Key**, the **Public Base URL** (senders, wallet) and the
**Composition Base URL** (preview, send, status, search). Both are bare https origins;
nothing is defaulted or inferred, redirects are not followed, and URLs with a path or query
are refused. The credential test only reads `GET /v1/senders?limit=1` on the public origin.

### Operations

Message → Preview / Send / Get, Messages → Search, Sender → List (approved only by default),
Wallet → Get Balance, Customer Event → Track / Identify. See the table above for the exact
routes.

**Customer events** (CRM, needs CRM ingest support) use a separate credential, **Messagio Event
Ingest API**: a secret event key (`msk_ev_…`) and the Ingest Base URL. A customer API key
cannot write events and an event key cannot send messages. The routes are write-only, so the
credential has no test call. An empty Event ID becomes
`n8n-<execution id>-<node id>-<item index>` (a digest of the node name when the node has no
id), so several event nodes in one workflow never collide. The server counts the same ID with
the same body as a duplicate and refuses the same ID with a different body as
`event_id_conflict` (409). n8n does not expose the execution start time to a node, so a
derived Event ID **requires Timestamp** (map the source event time) and a retry resends the
identical item; with an explicit Event ID an empty Timestamp is the run time. Record marketing consent GRANTED only when your system
holds the proof.

- **Idempotency**: an empty key on Send becomes `n8n-<execution id>-<item index>`. Re-running
  the same execution replays; retrying as a *new* execution produces a new key. Map a business
  key (an order ID) whenever a duplicate send matters.
- A network error or 5xx after Send does not prove the server refused it. Retry only with the
  same key.
- Search takes canonical UTC strings and a window of at most 31 days, returns one page and
  never paginates automatically; pass `next_after_id` back as After ID with the same filters.
- TEST mode is not a promise of free delivery; an accepted (202) answer is not delivery.
- Errors surface only the HTTP status and the stable error code; raw server messages are dropped.

### Implementation notes

The node calls HTTP through n8n's `httpRequestWithAuthentication` to respect n8n credentials and proxy settings. `n8n-workflow` is a peer dependency
(provided by n8n at runtime) and a pinned dev dependency for type-checking and tests.
