# API429 Retry Lab

[API429](https://api429.com/en/company) is named after HTTP 429 Too Many Requests. This Node.js library retries a request only when the caller confirms that replay is safe and the limit is temporary.

## A 10,000-job experiment on localhost

Doubling batch width from eight to sixteen added 2,492 HTTP 429 responses without saving a single logical tick. Both runs finished all 2,500 jobs in 313 ticks.

![Local experiment, total attempts per batch width](results/chart.svg)

| Batch width | Jobs | HTTP attempts | 429 responses | Logical ticks |
|---:|---:|---:|---:|---:|
| 2 | 2,500 | 2,500 | 0 | 1,250 |
| 4 | 2,500 | 2,500 | 0 | 625 |
| 8 | 2,500 | 2,500 | 0 | 313 |
| 16 | 2,500 | 4,992 | 2,492 | 313 |

We sent 12,492 HTTP requests to a local Node server. Each tick represents a simulated second. The server accepts the first eight positions in each batch and sends HTTP 429 with Retry-After of one second for all later positions. The client assigns positions before dispatch so network timing cannot change which jobs succeed. Retries go first in the next batch, with three attempts allowed per job. All jobs succeeded. The final partial batch explains why the tick count rounds up.

This controlled demonstration illustrates excess traffic under an imposed quota. The server threshold is an input. No AI models or external services were called. Ticks measure simulated scheduling only. Real limits, billable usage, burst windows and latency vary. The experiment tests queue width and the header parser. The library’s randomized real-time retry loop has separate tests.

**Practical choice.** Give workers one shared request budget and count retries against it. Verify whether token and spending limits apply separately. Pause when a balance or quota needs intervention.

[Summary JSON](results/summary.json) · [Batch observations CSV](results/batches.csv) · [Experiment source](experiment.js)

## Run locally

Use Node.js 22 or newer. No dependencies, credentials or installation required. From the project directory run

```sh
npm test
npm run experiment
```

The second command replaces the three generated files under results. The server listens on an ephemeral loopback port and closes after the experiment.

## Use the library

Copy index.js into an ES module project. Example for a read-only GET to an API that documents the error code rate_limit_error.

```js
import { retry429 } from './index.js';

export function readReport(url) {
  return retry429(({signal}) => fetch(url, {signal}), {
    safeToReplay: true,
    isTransient: async response => {
      const data = await response.clone().json().catch(() => null);
      return data?.error?.type === 'rate_limit_error';
    },
    signal: AbortSignal.timeout(15000),
    maxAttempts: 3,
    maxWaitMs: 10000
  });
}
```

Check the final response status. The returned body remains readable. Only inspect small, trusted error payloads. Use a fresh request for each attempt. Never opt into replaying a chargeable operation unless the API guarantees safe replay, for example with an idempotency key.

The defaults permit one initial call and require explicit replay consent and classification before any retry. Waits use exponential backoff starting at 250 ms plus jitter, respecting the server minimum. An invalid Retry-After or an excessive delay returns the latest response. The delay budget covers requested sleeps. Pass an AbortSignal through to fetch for a total deadline. Network errors propagate. See [HTTP 429](https://www.rfc-editor.org/rfc/rfc6585#section-4) and [Retry-After](https://www.rfc-editor.org/rfc/rfc9110#section-10.2.3).

## На русском

[API429](https://api429.com/company) назван в честь ошибки HTTP 429 Too Many Requests. Мы проверили, что происходит с очередью, если отправлять запросы вдвое быстрее заданного лимита.

Локальный сервер принимал первые восемь запросов за условную секунду. Остальные получали 429 с указанием подождать секунду. В следующей партии повторы шли первыми. На одно задание отводилось до трёх попыток.

На четырёх сериях по 2 500 заданий мы фактически отправили 12 492 HTTP-запроса на собственный локальный сервер. При ширине партии 8 и 16 обработка заняла одинаковые 313 тактов. Вторая очередь создала 2 492 лишних обращения. Все задания завершились успешно.

Лимит восемь задан условиями эксперимента. Переносить это число на рабочий API нельзя. Реальные нейросети мы не вызывали. Время моделировалось, поэтому по результатам нельзя судить о скорости моделей.

Практический вывод — распределяйте общий лимит между процессами и учитывайте повторы. Если закончилась квота, сначала разберитесь с оплатой или лимитом проекта. Библиотека по умолчанию ничего не повторяет. Она требует явного подтверждения, что запрос можно повторить безопасно и ошибка временная.

[Подробнее об ошибке 429](https://api429.com/errors/429-too-many-requests) · [Код эксперимента](experiment.js) · [Данные по тактам](results/batches.csv)

MIT · API429

## Live measurement, 25 December 2026

[GPT-6 Luna, 9,953 attempts](results/luna-20261225/README.md) · [По-русски](results/luna-20261225/ru.md) · [Offline reproduction](results/luna-20261225/analyze.py)
