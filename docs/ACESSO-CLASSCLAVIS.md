# Acesso, licença e tempos do ClassAuthor

O ClassAuthor deve ser aberto pelo card disponível no ClassAtrium. Digitar ou guardar o endereço `https://classauthor.vercel.app/` não concede acesso: sem uma autorização válida, a tela mostra apenas a portaria e o botão de retorno ao ClassAtrium.

## O que acontece ao abrir

1. O professor se identifica no ClassAtrium com seu código pessoal.
2. O ClassAtrium exibe somente as ferramentas abrangidas por licenças vigentes.
3. Ao clicar no ClassAuthor, o ClassClavis gera uma concessão de abertura de uso único, válida por até **5 minutos**. A contagem começa quando a concessão é emitida, não quando o professor chega à tela seguinte.
4. O ClassAuthor consome essa concessão e cria uma sessão exclusiva da ferramenta, válida por até **8 horas**. A contagem começa na troca da concessão. A sessão fica somente na aba (`sessionStorage`): fechar a aba normalmente remove a cópia do navegador.
5. Cada operação da API do ClassAuthor envia essa sessão ao servidor. O servidor consulta o ClassClavis e confirma novamente a aplicação, a capacidade `app.launch` e a licença atual.

O navegador aceita a concessão somente quando ela aponta para a API oficial do ClassClavis (ou para `localhost` no desenvolvimento). Um fragmento montado por terceiros não pode indicar um servidor falso para simular uma autorização.

Os cinco minutos não são o tempo disponível para trabalhar: são apenas a janela para concluir a passagem do Atrium ao Author. As até oito horas permitem o trabalho contínuo, mas não mantêm uma licença revogada artificialmente ativa. Se a licença for revogada, encerrada ou vencer, a próxima operação é bloqueada mesmo antes de terminar a sessão nominal.

## Três elementos que não devem ser confundidos

- **Licença ClassClavis:** define se a pessoa pode usar o ClassAuthor. É sempre obrigatória na publicação Vercel.
- **Código `AULA_ACCESS_CODE`:** autoriza o consumo das chaves de IA que pertencem ao servidor. Não é licença, não libera a portaria e não precisa ser informado por quem usa chave própria.
- **Chave própria de IA:** permite que o professor pague e use seu próprio provedor. Ela não concede licença do Ecossistema e não contorna o ClassClavis.

## Revogação e indisponibilidade

Uma licença revogada ou encerrada produz bloqueio de autorização. Uma indisponibilidade temporária do ClassClavis produz erro de serviço e não libera a operação por tolerância. A decisão é fechada por segurança: sem confirmação válida, a API sensível não executa a ação.

O diagnóstico `GET /api/health` permanece público para monitoramento e não executa autoria, geração, exportação ou alteração de dados.

### Compatibilidade temporária com o ClassAtelier

Quatro ações que o ClassAtelier publicado já pede ao servidor do ClassAuthor — `figure`, `slides`, `captions` e `videosummary` — preservam temporariamente a política anterior de origem permitida mais `AULA_ACCESS_CODE` ou chave própria. Elas não abrem o estúdio, não liberam planejamento, geração de aula, exportação ou demais rotas do ClassAuthor. Essa exceção deve ser removida quando a CAPA do ClassAtelier transportar e validar sua própria sessão ClassClavis; bloqueá-la antes dessa etapa interromperia funções atualmente em produção.

## Configuração

- `CLASSCLAVIS_ENFORCE`: `true` força a proteção; `false` desliga somente para diagnóstico controlado. Na Vercel, a proteção é ativada automaticamente quando a variável não é definida.
- `CLASSCLAVIS_API_URL`: endereço da API do ClassClavis. Sem valor, usa a homologação oficial.
- `AULA_ACCESS_CODE`: continua separado e serve somente às chaves de IA do servidor.

A referência canônica de todos os tempos do Ecossistema está em [PRAZOS-E-VALIDADES.md](https://github.com/rgbittencourt/classclavis/blob/main/docs/PRAZOS-E-VALIDADES.md).
