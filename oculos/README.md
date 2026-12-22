# FGC Reality 0.1 — FGC Studios

Protótipo de realidade aumentada por vídeo, em português, para o Galaxy A34 5G e outros celulares Android com Chrome recente. Não requer Firebase, servidor próprio, instalação de APK ou treinamento de IA.

## Publicar no GitHub Pages
1. Extraia o ZIP no computador.
2. Crie um repositório público no GitHub, por exemplo `fgc-reality`.
3. Envie **os arquivos dentro da pasta** (index.html, style.css, app.js, gestures.js, README.md e .nojekyll) à raiz do repositório. Não envie apenas o ZIP.
4. Em Settings > Pages, escolha Deploy from a branch, branch main, pasta /(root), e Save.
5. Após o deploy, abra pelo Chrome do celular o endereço mostrado em Pages, normalmente https://SEU-USUARIO.github.io/fgc-reality/. Mantenha HTTPS habilitado.
6. Gire o celular na horizontal, toque em Ativar câmera e IA e permita a câmera. Aguarde carregar o modelo.

## Testar no A34 (primeiro sem suporte)
- Teste sentado, em um lugar imóvel e iluminado. Não use andando, dirigindo, subindo escadas ou perto de obstáculos; o vídeo pode atrasar/congelar e a visão periférica fica limitada.
- Use a câmera traseira desobstruída. Mostre uma ou duas mãos a aproximadamente 30–60 cm da câmera, com os dedos visíveis.
- O círculo azul indica o meio entre polegar e indicador. Aproxime os dois dedos para formar uma pinça dentro de um botão. Solte antes de selecionar novamente. Um círculo verde indica pinça.
- Painel: pressione +1 para testar cliques. Alvos: selecione alvos que mudam de posição. Ajustes: alterne pontos, modo e separação.
- O botão Óculos divide a imagem em duas cópias. Aplique Tela cheia e gire para horizontal; se o Chrome recusar o bloqueio de orientação, gire manualmente.
- Ajustes: altere separação horizontal (0% inicialmente), sensibilidade, espelhamento, desenho de pontos e frequência de IA. A separação é deslocamento digital, não uma medida física de distância interpupilar. Pare se sentir desconforto.
- O contador FPS mede a taxa de desenho da interface; IA Hz mede as inferências efetivamente concluídas. Não são a taxa da câmera nem medida de latência de ponta a ponta.
- Parar libera a câmera e a IA. Mudar de aba ou sair da página também interrompe a sessão.
- Experimentar sem câmera: sessão de demonstração com fundo em grade e botões por toque; nenhuma IA é simulada.

## Solução de problemas
- Câmera negada: no Chrome, abra permissões do site e permita câmera. Use HTTPS, não a prévia de um arquivo local. Feche outros apps usando a câmera.
- IA não carrega: confirme acesso à internet (CDN jsDelivr e storage.googleapis.com). Abra Ajustes > Recarregar IA. A câmera continua funcionando sem a IA.
- Se o celular aquecer ou ficar lento: selecione Econômico (15 Hz) e o modo normal. Faça pausas.
- Se detectar poucas pinças: aumente um pouco a sensibilidade; se clicar por engano, reduza. Melhore a iluminação e mantenha as mãos dentro da imagem. Evite cruzá-las.
- Se não localizar a mão em modo óculos: a imagem é recortada para preencher cada olho. Volte ao modo normal para calibrar.
- Para testar no PC, dentro da pasta, execute `python -m http.server 8000` e acesse http://localhost:8000. Acesso via IP local HTTP do celular não é equivalente a localhost: use o GitHub Pages HTTPS.

## Implementação e arquivos
- index.html: estrutura, controles e permissões iniciadas por botão.
- style.css: layout responsivo, interface azul/preta/branca.
- app.js: câmera 720p/30 solicitada (navegador pode negociar valores diferentes), renderização Canvas, duas mãos via MediaPipe Tasks Vision, GPU com fallback CPU, painel e alvos, configuração.
- gestures.js: geometria, normalização da pinça, histerese e teste de colisão.
- .nojekyll: publicação estática no GitHub Pages.
- O MediaPipe 0.10.21 é carregado do jsDelivr, e o modelo Hand Landmarker float16 v1 do Google. Processamento de imagens no dispositivo; o código não envia quadros da câmera para servidor. O navegador faz requisições para carregar a biblioteca/modelo. Internet necessária para a carga inicial.

## Limitações
Versão 0.1: a câmera fornece visão monocular, duplicada no modo óculos; não há estereoscopia verdadeira, correção para lentes, ancoragem no mundo, SLAM, giroscópio, rastreamento de cabeça, oclusão de objetos reais ou conexão com jogos no PC. Os painéis são fixos na tela e a pinça é uma heurística em 2D. Cruzamento de mãos, iluminação e recorte da imagem podem prejudicar a precisão. Não se promete 30 FPS no A34; a frequência da IA é limitada pelo desempenho real. Requer validação física no aparelho com sua versão do Chrome.

Referências:
- https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web
- https://developers.google.com/edge/api/mediapipe/js/tasks-vision.handlandmarker
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
