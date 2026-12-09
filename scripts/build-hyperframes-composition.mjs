import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { buildCinematicHyperFramesHtml } from '../src/lib/hyperframes-html.mjs';
import { synthesizeGeminiTts } from '../src/lib/gemini-tts.mjs';

const VOICE_MAP = {
  female: 'vi-VN-HoaiMyNeural',
  male: 'vi-VN-NamMinhNeural',
};

function formatSec(seconds) {
  return Number(seconds.toFixed(3)).toString();
}

function parseCliArgs(argv) {
  const opts = {
    scriptBase64: '',
    scriptFile: '',
    voice: 'female',
    outDir: '',
    skipTts: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--skip-tts') {
      opts.skipTts = true;
      continue;
    }

    const eqIdx = arg.indexOf('=');
    const flag = eqIdx >= 0 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx >= 0 ? arg.slice(eqIdx + 1) : null;

    const readValue = () => {
      if (inlineVal !== null) {
        return inlineVal;
      }
      i += 1;
      if (i >= argv.length) {
        throw new Error(`Missing value for flag ${flag}`);
      }
      return argv[i];
    };

    if (flag === '--script-base64') {
      opts.scriptBase64 = readValue();
    } else if (flag === '--script-file') {
      opts.scriptFile = readValue();
    } else if (flag === '--voice') {
      opts.voice = readValue();
    } else if (flag === '--out-dir') {
      opts.outDir = readValue();
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  if (!opts.outDir.trim()) {
    throw new Error('--out-dir is required');
  }
  if (!opts.scriptBase64 && !opts.scriptFile) {
    throw new Error('Either --script-base64 or --script-file is required');
  }
  if (opts.scriptBase64 && opts.scriptFile) {
    throw new Error('Provide only one of --script-base64 or --script-file');
  }
  if (!(opts.voice in VOICE_MAP)) {
    throw new Error(`Invalid --voice "${opts.voice}". Expected "female" or "male".`);
  }

  return opts;
}

function loadAndValidateScript(opts) {
  let rawJson;
  if (opts.scriptFile) {
    rawJson = fs.readFileSync(opts.scriptFile, 'utf8');
  } else {
    const normalizedB64 = opts.scriptBase64.replace(/\s+/g, '');
    if (!normalizedB64) {
      throw new Error('--script-base64 must not be empty');
    }
    rawJson = Buffer.from(normalizedB64, 'base64').toString('utf8');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid VideoScript JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('VideoScript must be a JSON object');
  }
  if (typeof parsed.title !== 'string' || !parsed.title.trim()) {
    throw new Error('VideoScript.title must be a non-empty string');
  }
  if (typeof parsed.grade !== 'string' || !parsed.grade.trim()) {
    throw new Error('VideoScript.grade must be a non-empty string');
  }
  if (!Array.isArray(parsed.slides) || parsed.slides.length === 0) {
    throw new Error('VideoScript.slides must be a non-empty array');
  }

  const slides = parsed.slides.map((slide, idx) => {
    if (!slide || typeof slide !== 'object' || Array.isArray(slide)) {
      throw new Error(`Slide ${idx} must be an object`);
    }
    if (typeof slide.heading !== 'string' || !slide.heading.trim()) {
      throw new Error(`Slide ${idx}.heading must be a non-empty string`);
    }
    if (typeof slide.narration !== 'string' || !slide.narration.trim()) {
      throw new Error(`Slide ${idx}.narration must be a non-empty string`);
    }
    if (!Array.isArray(slide.bullets) || slide.bullets.some((b) => typeof b !== 'string')) {
      throw new Error(`Slide ${idx}.bullets must be an array of strings`);
    }
    const rawDuration = Number(slide.durationSec);
    if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
      throw new Error(`Slide ${idx}.durationSec must be a positive finite number`);
    }

    return {
      id: typeof slide.id === 'string' && slide.id.trim() ? slide.id : `slide-${idx + 1}`,
      kind: typeof slide.kind === 'string' && slide.kind.trim() ? slide.kind : 'step',
      heading: slide.heading,
      bullets: slide.bullets,
      mathFormula:
        typeof slide.mathFormula === 'string' && slide.mathFormula.trim().length > 0
          ? slide.mathFormula
          : undefined,
      narration: slide.narration,
      durationSec: Math.min(60, Math.max(4, rawDuration)),
    };
  });

  const totalDurationSec = slides.reduce((sum, s) => sum + s.durationSec, 0);

  return {
    title: parsed.title,
    grade: parsed.grade,
    totalDurationSec,
    slides,
  };
}

async function synthesizeSlideAudio(slides, voiceKey, outDir) {
  const voiceName = VOICE_MAP[voiceKey];
  const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  const audioFiles = new Array(slides.length).fill(null);

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i];
    let producedFile = null;

    // 1) Primary: Expressive Gemini Native TTS if GEMINI_API_KEY secret is configured
    if (geminiKey) {
      if (i > 0) {
        // Gentle spacing between slides to respect free-tier RPM
        await new Promise((r) => setTimeout(r, 1200));
      }
      const gem = await synthesizeGeminiTts({
        apiKey: geminiKey,
        text: slide.narration,
        voice: voiceKey,
      });
      if (gem && gem.bytes.byteLength > 0) {
        const fileName = `audio-${i}.${gem.ext}`;
        fs.writeFileSync(path.join(outDir, fileName), gem.bytes);
        producedFile = fileName;
        console.log(`[tts] Slide ${i}: synthesized with Gemini Native TTS (${fileName})`);
      } else {
        console.warn(`[warn] Gemini TTS unavailable for slide ${i}; falling back to edge-tts`);
      }
    }

    // 2) Fallback: edge-tts with slightly warmer/slower pacing
    if (!producedFile) {
      const audioFileName = `audio-${i}.mp3`;
      const audioPath = path.join(outDir, audioFileName);
      try {
        execFileSync(
          'python3',
          [
            '-m',
            'edge_tts',
            '--voice',
            voiceName,
            '--rate=-6%',
            '--pitch=+2Hz',
            `--text=${slide.narration}`,
            '--write-media',
            audioPath,
          ],
          { stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 },
        );

        if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
          throw new Error('edge-tts produced an empty audio file');
        }
        producedFile = audioFileName;
      } catch (ttsErr) {
        console.warn(
          `[warn] edge-tts failed for slide ${i}; falling back to silent captioned slide: ${
            ttsErr instanceof Error ? ttsErr.message : String(ttsErr)
          }`,
        );
        if (fs.existsSync(audioPath)) {
          try {
            fs.unlinkSync(audioPath);
          } catch {
            // Ignore cleanup errors for partial TTS output.
          }
        }
      }
    }

    if (producedFile) {
      audioFiles[i] = producedFile;
      const fullPath = path.join(outDir, producedFile);
      try {
        const probeOut = execFileSync(
          'ffprobe',
          [
            '-v',
            'error',
            '-show_entries',
            'format=duration',
            '-of',
            'default=noprint_wrappers=1:nokey=1',
            fullPath,
          ],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000 },
        );
        const audioDur = Number.parseFloat(probeOut.trim());
        if (Number.isFinite(audioDur) && audioDur > 0) {
          slide.durationSec = Math.max(4, Math.ceil(audioDur) + 1);
        }
      } catch (probeErr) {
        console.warn(
          `[warn] ffprobe failed for slide ${i} (${producedFile}), keeping duration ${slide.durationSec}s: ${
            probeErr instanceof Error ? probeErr.message : String(probeErr)
          }`,
        );
      }
    }
  }

  return audioFiles;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const script = loadAndValidateScript(opts);
  const outDir = path.resolve(opts.outDir);

  fs.mkdirSync(outDir, { recursive: true });

  const audioFiles = opts.skipTts
    ? new Array(script.slides.length).fill(null)
    : await synthesizeSlideAudio(script.slides, opts.voice, outDir);

  script.totalDurationSec = script.slides.reduce((sum, s) => sum + s.durationSec, 0);

  const html = buildCinematicHyperFramesHtml(script, { audioFiles });
  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(outDir, 'script.json'), JSON.stringify(script, null, 2), 'utf8');

  const audioCount = audioFiles.filter(Boolean).length;
  console.log(
    `Built cinematic 1920x1080 HyperFrames composition in ${outDir} (${script.slides.length} slides, ${formatSec(
      script.totalDurationSec,
    )}s, ${audioCount}/${script.slides.length} TTS audio tracks)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
