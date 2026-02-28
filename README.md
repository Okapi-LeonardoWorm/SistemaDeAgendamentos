# Sistema de Atendimentos (Web + Mobile)

Aplicação para cadastro de pacientes, agendamento de consultas e dashboard de atendimentos.

## Stack

- Frontend: Expo + React Native + React Native Web (TypeScript)
- Backend: Node.js + Fastify (TypeScript)
- Banco: SQLite em `server/data.sqlite`

Compatibilidade mobile: projeto fixado em Expo SDK 54 para uso com Expo Go.

## Estrutura

- `app/` → aplicativo multiplataforma (web e celular)
- `server/` → API local em rede + SQLite

## Como rodar

### 1) Subir API (servidor local)

```bash
cd server
npm install
npm run dev
```

A API sobe na porta 3333.

### 2) Configurar IP da API no app

Edite `app/src/config/api.ts`:

```ts
export const API_BASE_URL = 'http://SEU_IP_NA_REDE:3333';
```

Exemplo atual: `http://192.168.3.6:3333`.

### 3) Rodar frontend (web)

```bash
cd app
npm install
npm run web
```

### 4) Rodar no celular com Expo Go

```bash
cd app
npm start
```

Com celular e computador na mesma rede, abra o Expo Go e escaneie o QR Code.

### 5) Rodar em túnel (opcional)

```bash
cd app
npm run start:tunnel
```

## Scripts úteis

### Backend (`server/package.json`)

- `npm run dev` → API em modo desenvolvimento
- `npm run start` → API em modo execução
- `npm run import:mock` → importa pacientes de arquivo mock
- `npm run seed:appointments` → gera agendamentos aleatórios no período histórico
- `npm run complete:scheduled` → conclui em lote agendamentos até 26/02/2026

### Frontend (`app/package.json`)

- `npm start` → Expo (LAN)
- `npm run start:tunnel` → Expo (túnel)
- `npm run web` → Expo Web

## Funcionalidades atuais

- **Pacientes**
  - Cadastro/edição de paciente (nome obrigatório; demais campos opcionais)
  - Busca por nome, CPF, RG e telefone
  - Paginação da listagem

- **Agendamentos**
  - Novo agendamento com busca de paciente
  - Conclusão de agendamento
  - Paginação da listagem
  - Filtros rápidos: hoje, esta semana, este mês
  - Filtros completos: período e paciente

- **Dashboard**
  - Filtro por período e sexo
  - Exibe total de atendimentos no período
  - Período padrão: últimos 30 dias

## Endpoints principais

- `GET /health`
- `GET /patients?search=&limit=&offset=`
- `POST /patients`
- `PUT /patients/:id`
- `GET /appointments?from=&to=&patientId=&limit=&offset=`
- `POST /appointments`
- `POST /visits/walkin`
- `POST /visits/from-appointment`
- `GET /dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD&sex=all|masculino|feminino|outro`

## Observações

- Web e mobile compartilham o mesmo banco ao apontarem para a mesma API.
- Se o IP da máquina mudar, atualize `app/src/config/api.ts`.
- Se aparecer erro de porta em uso (`EADDRINUSE: 3333`), finalize o processo anterior antes de iniciar a API novamente.
