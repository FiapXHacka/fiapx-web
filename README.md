# fiapx-web

Front-end da plataforma **FIAP X** (React, Vite e TypeScript): criar conta, entrar, enviar vídeos, acompanhar o status e
baixar o `.zip` com as imagens.

> Parte da plataforma FIAP X: arquitetura, ADRs e contratos ficam em [`FiapXHacka/fiapx`](https://github.com/FiapXHacka/fiapx).

## Rodar localmente

Requer Node 24 e a plataforma no ar em `http://localhost:8080` (veja o README do repositório `fiapx`).

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # testes de unidade
npm run e2e      # fluxo completo no Chrome instalado; precisa da plataforma no ar
npm run build    # confere os tipos e gera dist/
```

O Vite encaminha `/auth` e `/videos` para o gateway, então o navegador usa uma única origem e não precisa de CORS na API.
Para usar outro endereço: `FIAPX_GATEWAY=http://localhost:9090 npm run dev`.

A `video-api` precisa ter os endpoints de vídeo e o consumo dos eventos de processamento. Enquanto isso não chega à
`main`, use a branch `feat/5-consume-processing-events`.

## Publicação

O `ci.yml` testa cada PR e, na `main`, publica no GitHub Pages: https://fiapxhacka.github.io/fiapx-web/

O endereço da API vem da variável `API_URL` do repositório (Settings → Secrets and variables → Actions → Variables). Sem
ela, o site mostra o produto e o exemplo, mas não oferece contas. Para ligar o site à plataforma na AWS:

1. CORS no API Gateway (`fiapx-infra-k8s`): origem `https://fiapxhacka.github.io`, métodos `GET` e `POST`, cabeçalhos
   `Authorization` e `Content-Type`, e `Retry-After` exposto.
2. A mesma origem em `video_storage_cors_allowed_origins` (`fiapx-infra-db`).
3. Um endpoint na `video-api` que devolva a URL de download em JSON (veja **Download** abaixo) e o uso dele em `api.ts`.
4. Definir `API_URL` e rodar o workflow de novo.

## Decisões

- **Upload** direto no S3 em três chamadas: criar, `PUT` na URL pré-assinada, confirmar (ADR-0008). Até 3 envios ao mesmo tempo.
- **Falhas temporárias** (rede, `5xx`) no `PUT` e na confirmação são repetidas até 3 vezes. A criação não é idempotente, então só o `429` é repetido.
- **Status** por polling a cada 3 s, só enquanto há vídeo na fila ou em processamento (ADR-0010).
- **Token** em `sessionStorage`; com o token expirado (60 min, sem refresh token, ADR-0011), a tela pede a senha e os
  envios em andamento continuam depois.
- **Tema** escuro por padrão; o botão no topo troca para o claro e a escolha fica no `localStorage`.
- **Imagens** lidas uma a uma de dentro do `.zip`, com requisições `Range` na URL pré-assinada (`zip.ts`): a galeria não baixa
  o arquivo inteiro. Cada miniatura ainda baixa um PNG em tamanho real; se isso pesar, o `video-processor` pode gerar miniaturas.
- **Exemplo da página inicial:** `public/exemplo.zip` é a saída real da plataforma para um clipe da animação `Scene.tsx`.
- **Limites e prazos** mostrados na tela (500 MB, 10 min, 7 e 30 dias) repetem os da plataforma (ADR-0008 e ADR-0018). Se
  mudarem lá, mude em `upload.ts`, `VideoCard.tsx` e `Landing.tsx`.
- **Download:** segue o `302` com `fetch`, pega a URL pré-assinada final e deixa o navegador baixar o arquivo.
  Isso depende de a página e a API estarem na mesma origem. No GitHub Pages, a API precisa devolver a URL em JSON.
