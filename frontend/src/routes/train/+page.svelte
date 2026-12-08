<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { browser } from "$app/environment";
  import { YIN } from "pitchfinder";

  // --- Estados de gravação ---
  let isRecording = $state(false);
  let audioUrl: string | null = $state(null);
  let mediaRecorder: MediaRecorder | null = null;
  let audioChunks: Blob[] = [];
  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let detectPitch: any = null;
  let buffer: Float32Array<ArrayBuffer> | null = null;
  let animationFrameId: number;

  // --- Configurações do Piano Roll (MIDI Scale) ---
  let canvasElement: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;

  // C2 (Nota 36) até B5 (Nota 83) = 4 Oitavas = 48 notas totais
  const MIN_MIDI = 45;
  const MAX_MIDI = 76;
  const TOTAL_NOTES = MAX_MIDI - MIN_MIDI + 1; // 48
  const MIN_FREQ = 440 * Math.pow(2, (MIN_MIDI - 69) / 12);
  const MAX_FREQ = 440 * Math.pow(2, (MAX_MIDI - 69) / 12);

  // Ajustando a altura do canvas para caber as 48 notas perfeitamente
  const CANVAS_HEIGHT = 600;
  const CANVAS_WIDTH = 600;
  const NOTE_HEIGHT = CANVAS_HEIGHT / TOTAL_NOTES;

  const SCROLL_SPEED = 2;
  const LEGEND_WIDTH = 55; // Espaço reservado para o texto na esquerda

  const noteStrings = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  let pitchHistory: Array<{ x: number; y: number }> = [];

  // --- Ciclo de Vida ---
  onMount(() => {
    ctx = canvasElement.getContext("2d")!;
    drawBackground();
  });

  onDestroy(() => {
    if (browser && animationFrameId) {
      cancelAnimationFrame(animationFrameId);
    }
  });

  // --- Funções Auxiliares de Matemática ---

  // Converte frequência (Hz) para uma posição Y exata nas linhas das notas
  function freqToY(freq: number): number {
    // 1. Converte a frequência em número da nota MIDI
    const midiFloat = 12 * Math.log2(freq / 440) + 69;

    // 2. Transforma o MIDI na posição Y do Canvas (invertido: agudos em cima)
    const yPosition = CANVAS_HEIGHT - (midiFloat - MIN_MIDI) * NOTE_HEIGHT;
    return yPosition - NOTE_HEIGHT; // Compensa para desenhar no meio da faixa
  }

  // --- Funções de Desenho no Canvas ---

  function drawBackground() {
    if (!ctx) return;

    // 1. Desenha as faixas de cada nota e os textos
    for (let i = 0; i < TOTAL_NOTES; i++) {
      const midi = MIN_MIDI + i;
      const noteIndex = midi % 12;
      const noteName = noteStrings[noteIndex];
      const octave = Math.floor(midi / 12) - 1;
      const isBlackKey = noteName.includes("#");

      // Calcula o Y desta nota (de baixo para cima)
      const y = CANVAS_HEIGHT - i * NOTE_HEIGHT - NOTE_HEIGHT;

      // Cor de fundo: Cinza escuro para sustenidos, mais claro para notas normais
      ctx.fillStyle = isBlackKey ? "#1a1a1a" : "#2a2a2a";
      ctx.fillRect(0, y, CANVAS_WIDTH, NOTE_HEIGHT);

      // Linha separadora discreta
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_WIDTH, y);
      ctx.stroke();

      // Texto da Legenda (ex: C3, D#4)
      ctx.fillStyle = isBlackKey ? "#555" : "#aaa"; // Sustenidos mais apagados
      const fontSize = Math.max(10, Math.floor(NOTE_HEIGHT * 0.7));
      ctx.font = `bold ${fontSize}px monospace`;
      const texty = y + NOTE_HEIGHT / 2 + fontSize / 3;
      ctx.fillText(`${noteName}${octave}`, 8, texty);
    }

    // 2. Desenha a linha vertical que separa a legenda da área de rolagem
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(LEGEND_WIDTH, 0);
    ctx.lineTo(LEGEND_WIDTH, CANVAS_HEIGHT);
    ctx.stroke();

    // 3. Linha vermelha de "Tempo Atual" na direita
    ctx.strokeStyle = "rgba(255, 0, 0, 0.7)";
    ctx.beginPath();
    ctx.moveTo(CANVAS_WIDTH - 2, 0);
    ctx.lineTo(CANVAS_WIDTH - 2, CANVAS_HEIGHT);
    ctx.stroke();
  }

  function drawPianoRoll() {
    if (!ctx) return;

    // Atualiza posições e DESTROI as notas que baterem na linha da legenda (x <= LEGEND_WIDTH)
    pitchHistory = pitchHistory
      .map((point) => ({ ...point, x: point.x - SCROLL_SPEED }))
      .filter((point) => point.x > LEGEND_WIDTH);

    // Redesenha a grade e a legenda limpas
    drawBackground();

    // Desenha o rastro da voz
    ctx.fillStyle = "#0f0";
    pitchHistory.forEach((point) => {
      // Desenha um bloquinho para cada frame
      ctx.fillRect(point.x, point.y, SCROLL_SPEED * 2, NOTE_HEIGHT);
    });
  }

  // --- Lógica de Microfone e Detecção (Mantida) ---

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, autoGainControl: true, noiseSuppression: false }
      });

      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
        audioUrl = null;
      }
      pitchHistory = [];

      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunks.push(event.data);
      };
      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
        audioUrl = URL.createObjectURL(audioBlob);
        audioChunks = [];
      };

      audioContext = new AudioContext();
      if (audioContext.state === "suspended") await audioContext.resume();

      const source = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      detectPitch = YIN({ sampleRate: audioContext.sampleRate });
      buffer = new Float32Array(analyser.fftSize) as Float32Array<ArrayBuffer>;

      isRecording = true;
      mediaRecorder.start();
      recordingLoop();
    } catch (error) {
      console.error("Erro:", error);
      alert("Não foi possível acessar o microfone.");
    }
  }

  function stopRecording() {
    if (mediaRecorder && isRecording) {
      isRecording = false;
      mediaRecorder.stop();
      mediaRecorder.stream.getTracks().forEach((track) => track.stop());
      if (audioContext) audioContext.close();
      if (browser) cancelAnimationFrame(animationFrameId);
    }
  }

  const recordingLoop = () => {
    if (!isRecording || !analyser || !buffer || !detectPitch) return;

    analyser.getFloatTimeDomainData(buffer as any);

    let maxVolume = 0;
    for (let i = 0; i < buffer.length; i++) {
      const absValue = Math.abs(buffer[i]);
      if (absValue > maxVolume) maxVolume = absValue;
    }

    if (maxVolume > 0.02) {
      const pitch = detectPitch(buffer);

      // Limita a detecção para caber nas 4 oitavas do gráfico
      // 65Hz (~C2) até 1046Hz (~C6)
      if (pitch && pitch > MIN_FREQ && pitch < MAX_FREQ) {
        pitchHistory.push({
          x: CANVAS_WIDTH,
          y: freqToY(pitch)
        });
      }
    }

    drawPianoRoll();
    animationFrameId = requestAnimationFrame(recordingLoop);
  };
</script>

<main class="container">
  <h1>Visualizador Piano Roll</h1>
  <p>Cante para ver a nota deslizar na grade exata.</p>

  <div class="controls">
    {#if !isRecording}
      <button class="start-btn" onclick={startRecording}>🎙️ Iniciar</button>
    {:else}
      <button class="stop-btn" onclick={stopRecording}>⏹️ Parar</button>
    {/if}
  </div>

  <div class="canvas-wrapper">
    <canvas bind:this={canvasElement} width={CANVAS_WIDTH} height={CANVAS_HEIGHT}></canvas>
  </div>

  {#if audioUrl && !isRecording}
    <div class="result-card">
      <audio src={audioUrl} controls></audio>
      <a href={audioUrl} download="meu_piano_roll.webm">
        <button class="download-btn">⬇️ Baixar</button>
      </a>
    </div>
  {/if}
</main>

<style>
  /* Mantenha o CSS simples apenas com o Canvas centrado */
  .container {
    max-width: 650px;
    margin: 2rem auto;
    font-family: sans-serif;
    text-align: center;
  }
  button {
    padding: 12px 24px;
    font-size: 1.1rem;
    border: none;
    border-radius: 8px;
    cursor: pointer;
    font-weight: bold;
    margin-bottom: 1rem;
  }
  .start-btn {
    background-color: #4caf50;
    color: white;
  }
  .stop-btn {
    background-color: #f44336;
    color: white;
  }

  .canvas-wrapper {
    border: 4px solid #444;
    border-radius: 8px;
    overflow: hidden;
    background: #222;
    display: inline-block; /* Para abraçar perfeitamente o canvas */
  }
  canvas {
    display: block;
  }

  .result-card {
    margin-top: 1rem;
  }
</style>
