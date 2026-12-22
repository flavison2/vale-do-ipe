# FGC Reality 0.2 — FGC Studios

Atualização experimental de desempenho e interação. Baseada na versão 0.1 já testada no Samsung Galaxy A34: 19–21 FPS sem mãos e cerca de 9 FPS com mãos.

## Atualizar o GitHub Pages
1. Extraia este ZIP.
2. No repositório usado na versão 0.1, envie os arquivos extraídos à raiz, substituindo os antigos. Inclua o novo ai-worker.js. Preserve a versão anterior se quiser comparar.
3. Aguarde o deploy do GitHub Pages. Abra o endereço HTTPS no Chrome do celular e recarregue a página. Confira se aparece "0.2" no topo.
4. Não abra o HTML por file://; a câmera e o Worker precisam de um contexto web compatível. Para testar no PC, execute python -m http.server 8000 e abra http://localhost:8000.
5. O MediaPipe 0.10.21 e o modelo Hand Landmarker continuam carregados por jsDelivr e Google Storage; não é necessário servidor próprio. A imagem é processada localmente pelo sistema.

## Teste comparativo no A34
Faça sentado, sem suporte de óculos, no mesmo ambiente e iluminação da 0.1.
1. Mantenha modo normal, qualidade Automática, resolução Automática, motor Web Worker e pontos ativados.
2. Ative a câmera e IA. Aguarde o status mostrar "Worker GPU" ou "Worker CPU". Se aparecer "Principal GPU/CPU", a compatibilidade entrou em ação: o Worker não está ativo.
3. Aguarde cinco segundos sem mãos e anote FPS, IA Hz e ms.
4. Mostre uma mão durante dez segundos; anote as três métricas.
5. Mostre duas mãos por dez segundos; anote as métricas.
6. Entre em Alvos, faça pinças e observe a precisão. Para evitar que a palma retorne ao menu durante o teste, desative "Abrir menu com palma aberta", se necessário.
7. Repita em modo óculos. Anote o motor (Worker GPU, Worker CPU ou Principal GPU/CPU), resolução e se aqueceu.
8. Se quiser comparar, em Ajustes selecione o motor Compatibilidade e repita sem mãos e com mãos. Essa comparação não reproduz exatamente a 0.1 porque a composição de vídeo agora é diferente.

### Métricas
- FPS: cadência de renderização da camada virtual, limitada a cerca de 30 FPS. O vídeo é composto diretamente pelo navegador; sua taxa real pode ser diferente.
- IA Hz: número de resultados concluídos por segundo.
- ms: tempo entre solicitar a captura para IA e receber o resultado (inclui captura, transferência, inferência e retorno; NÃO mede atraso total da câmera até os olhos).
- Mãos: quantidade de mãos na última análise válida.
- Auto: começa em 480 px na maior dimensão e até 15 Hz, pode ajustar para 320 px e 8–20 Hz. O navegador pode negociar a resolução de câmera solicitada (720p/30).
- Worker processa um quadro por vez; captura seguinte só quando o anterior terminou. A versão compatível limita IA a 10 Hz na thread principal.
- Resultado de IA parado por mais de 500 ms é descartado visualmente.

## Novas interações experimentais
- Mover janela: faça pinça no título da janela, mantenha fechada, mova a mão e solte.
- Redimensionar: faça pinça com duas mãos dentro da janela, afaste/aproxime e solte. Não se aplica ao jogo de alvos.
- Palma: mantenha os dedos estendidos por aproximadamente 0,65 s para voltar ao menu. É uma heurística, não classificação robusta da orientação da palma.
- Movimento da cabeça: em Ajustes, toque em "Ativar movimento da cabeça"; olhe em frente e toque "Recentrar janela e sensores". Depois feche Ajustes e gire o celular lentamente. O painel se desloca usando os ângulos relativos da orientação do dispositivo. Não é ancoragem espacial real, e pode variar com a posição, navegador e orientação da tela.
- Se alguma janela sair do lugar, use Recentrar. Desative o movimento da cabeça e a palma para comparar desempenho sem interferência.

## Segurança e limitações
O modo óculos duplica uma imagem monocular. Não há visão estereoscópica real, correção de lentes, SLAM, rastreamento posicional ou oclusão. Não use caminhando, dirigindo, nas escadas ou em locais com obstáculos. Faça testes sentado, pare em caso de calor ou desconforto.
Não há conexão com o PC ainda. A meta de 30 FPS é experimental e não garantida. Se a IA estiver lenta, escolha Econômico e 320 px; se as mãos pequenas não forem detectadas, escolha 640 px. O Worker pode não funcionar com a combinação navegador/WASM/GPU; o programa tenta CPU no Worker e então o motor principal. Recarregue a IA em Ajustes para tentar novamente.

## Arquivos
index.html, style.css, app.js e gestures.js: interface e lógica.
ai-worker.js: inferência assíncrona com MediaPipe.
.nojekyll: publicação estática.
test-gestures.mjs e test-app.mjs: testes locais com Node recente (lógica e integração com simuladores, sem câmera real).
