import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

export type Sound = 'click' | 'turn' | 'chat' | 'mention' | 'dice' | 'step' | 'coin' | 'pay' | 'buy' | 'build' | 'card' | 'magic' | 'error' | 'victory' | 'casino_dice' | 'casino_win' | 'casino_loss' | 'horse_start' | 'horse_run' | 'horse_finish' | 'roulette_spin' | 'roulette_click' | 'roulette_hit' | 'packet_open' | 'packet_lucky' | 'rps_count' | 'rps_reveal' | 'rps_win' | 'rotation_count' | 'rotation_switch';
type MusicScene = 'lobby' | 'game' | null;
const tracks = [
  '/audio/nikki-bianzhi-yuanjing.m4a',
  '/audio/nikki-caolan-guangdang.m4a',
  '/audio/nikki-yuanwang-anshui-yu-wuyan.m4a',
  '/audio/nikki-yuanwang-yaoye-de-jiejiao.m4a',
  '/audio/nikki-qiji-dalu-de-qidian.m4a',
];
/** 输入本机音量存储键和默认值，返回 0～1 的有效音量。 */
function volume(key: string, fallback: number): number {
  const stored = localStorage.getItem(key);
  const value = stored === null ? fallback : Number(stored);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}
export const audioPreferences = reactive({
  music: localStorage.getItem('dfw:music') !== 'off',
  sound: localStorage.getItem('dfw:turn-sound') !== 'off',
  backgroundMusic: localStorage.getItem('dfw:background-music') !== 'off',
  backgroundSound: localStorage.getItem('dfw:background-sound') !== 'off',
  musicVolume: volume('dfw:music-volume', 0.22),
  soundVolume: volume('dfw:sound-volume', 0.45),
});
export const audioBlocked = ref(false);
export const musicFailed = ref(false);
let context: AudioContext | undefined;
let musicGain: GainNode | undefined;
let soundGain: GainNode | undefined;
let scene: MusicScene = null;
let unlocked = false;
let music: HTMLAudioElement | undefined;
let trackIndex = 0;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;
let musicGeneration = 0;
const voices = new Set<AudioBufferSourceNode>();
const soundBuffers = new Map<Sound, Promise<AudioBuffer | null>>();
let soundGeneration = 0;
const lastPlayed = new Map<Sound, number>();
const sounds: Sound[] = ['click', 'turn', 'chat', 'mention', 'dice', 'step', 'coin', 'pay', 'buy', 'build', 'card', 'magic', 'error', 'victory', 'casino_dice', 'casino_win', 'casino_loss', 'horse_start', 'horse_run', 'horse_finish', 'roulette_spin', 'roulette_click', 'roulette_hit', 'packet_open', 'packet_lucky', 'rps_count', 'rps_reveal', 'rps_win', 'rotation_count', 'rotation_switch'];

/** 输入效果名及音频设备，返回缓存的原创 WAV；加载失败记录日志并允许下次重试。 */
function loadSound(sound: Sound, device: AudioContext): Promise<AudioBuffer | null> {
  const existing = soundBuffers.get(sound);
  if (existing) return existing;
  const pending = fetch(`/audio/sfx/${sound}.wav`).then(async response => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return device.decodeAudioData(await response.arrayBuffer());
  }).catch((error: unknown) => { soundBuffers.delete(sound); console.warn('游戏音效加载失败', sound, error); return null; });
  soundBuffers.set(sound, pending);
  return pending;
}

/** 输入效果名，按前后台音效偏好播放原创短音；静音或过期加载结果不补播。 */
export function playSound(sound: Sound): void {
  if (!audioPreferences.sound || !context || context.state !== 'running' || document.hidden && !audioPreferences.backgroundSound) return;
  const now = performance.now();
  if (now - (lastPlayed.get(sound) ?? -Infinity) < (sound === 'step' ? 80 : (sound === 'chat' || sound === 'mention') ? 350 : 60)) return;
  lastPlayed.set(sound, now);
  const device = context;
  const generation = soundGeneration;
  void loadSound(sound, device).then(buffer => {
    if (!buffer || context !== device || device.state !== 'running' || !audioPreferences.sound || document.hidden && !audioPreferences.backgroundSound || generation !== soundGeneration || performance.now() - now > 250) return;
    startVoice(device, buffer);
  });
}

/** 输入音频设备和短音采样，接入同一音量和静音控制，无返回值。 */
function startVoice(device: AudioContext, buffer: AudioBuffer): void {
  const voice = device.createBufferSource();
  voice.buffer = buffer;
  voice.connect(soundGain!);
  voices.add(voice);
  voice.onended = () => { voices.delete(voice); voice.disconnect(); };
  voice.start();
}

/** 输入接触面和碰撞速度，按材质与冲击力播放一次短音，无返回值。 */
export function playDiceImpact(surface: 'clock' | 'beacon' | 'lodge' | 'bakery' | 'wheel' | 'grass', speed: number): void {
  if (!audioPreferences.sound || !context || context.state !== 'running' || document.hidden && !audioPreferences.backgroundSound) return;
  // 依次为撞击、两处共振的频率及衰减率。钟楼余振最长，灯塔金属顶更亮，木屋和陶瓦迅速收声。
  const [body, ring, edge, decay] = {
    clock: [248, 784, 1625, 10],
    beacon: [329, 1243, 2960, 21],
    lodge: [176, 413, 918, 54],
    bakery: [281, 967, 2265, 37],
    wheel: [356, 1519, 3186, 16],
    grass: [126, 0, 0, 46],
  }[surface];
  const grass = surface === 'grass';
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(rate * Math.max(.16, 5 / decay)), rate);
  const samples = buffer.getChannelData(0);
  const strength = Math.min(.86, speed / 10) * (grass ? .78 : 1);
  let rustle = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate, phase = 2 * Math.PI * t, noise = Math.random() - .5;
    const thud = .55 * Math.sin(body * phase) * Math.exp(-37 * t);
    // 草地吸收高频碰撞，只留轻微的草叶摩擦。
    if (grass) rustle += .32 * (noise - rustle);
    const tap = grass ? .34 * rustle * Math.exp(-32 * t)
      : (.23 * Math.sin(ring * phase) + .095 * Math.sin(edge * phase)) * Math.exp(-decay * t) + noise * .32 * Math.exp(-215 * t);
    // 轮舱撞停的一刹，短促的金属碰响后紧跟一声衰减的轴承杂响。
    const rattle = surface === 'wheel' && t > .037 ? .27 * noise * Math.exp(-51 * (t - .037)) : 0;
    samples[i] = (thud + tap + rattle) * strength;
  }
  startVoice(context, buffer);
}

/** 无入参，停止仍在播放或等待的短音效，避免关闭声音后残留。 */
function stopSounds(): void { soundGeneration++; for (const voice of voices) voice.stop(); }

/** 无入参，按当前场景播放列表中的曲目，切歌淡出后淡入；过期播放结果不修改新场景。 */
function updateMusic(): void {
  clearTimeout(fadeTimer);
  const generation = ++musicGeneration;
  if (!music || !context || !musicGain) return;
  const track = scene && audioPreferences.music && (!document.hidden || audioPreferences.backgroundMusic) ? tracks[trackIndex] : null;
  musicGain.gain.cancelScheduledValues(context.currentTime);
  if (!track) { music.pause(); musicGain.gain.setValueAtTime(0, context.currentTime); return; }
  if (music.getAttribute('src') === track && !music.paused) {
    musicGain.gain.setTargetAtTime(audioPreferences.musicVolume, context.currentTime, 0.15); return;
  }
  musicGain.gain.setTargetAtTime(0, context.currentTime, 0.08);
  /** 无入参，开始当前曲目的播放并淡入；过期场景的播放结果直接忽略。 */
  function startTrack(): void {
    if (!track || generation !== musicGeneration || !music || !context || !musicGain) return;
    if (music.getAttribute('src') !== track) { music.pause(); music.src = track; musicFailed.value = false; }
    else if (music.error) music.load();
    musicGain.gain.setValueAtTime(0, context.currentTime);
    void music.play().then(() => {
      if (generation !== musicGeneration || !context || !musicGain) return;
      audioBlocked.value = false;
      musicFailed.value = false;
      musicGain.gain.setTargetAtTime(audioPreferences.musicVolume, context.currentTime, 0.25);
    }).catch((error: unknown) => {
      if (generation !== musicGeneration) return;
      if (error instanceof DOMException && error.name === 'NotAllowedError') audioBlocked.value = true;
      else musicFailed.value = true;
    });
  }
  if (music.paused) startTrack();
  else fadeTimer = setTimeout(startTrack, 240);
}

/** 无入参，整曲结束后切换下一首，列表末尾回到第一首，无返回值。 */
function nextTrack(): void {
  trackIndex = (trackIndex + 1) % tracks.length;
  updateMusic();
}

/** 输入可选试听标志，通过用户手势启用共享音频设备，返回启用是否成功。 */
export async function enableAudio(preview = false): Promise<boolean> {
  if (!audioPreferences.music && !audioPreferences.sound) return false;
  try {
    if (!context) {
      context = new AudioContext();
      soundGain = context.createGain(); soundGain.connect(context.destination);
      musicGain = context.createGain(); musicGain.connect(context.destination);
      music = new Audio(); music.preload = 'none';
      context.createMediaElementSource(music).connect(musicGain);
      music.addEventListener('ended', nextTrack);
      music.addEventListener('error', () => { musicFailed.value = true; });
      sounds.forEach(sound => { void loadSound(sound, context!); });
    }
    const shouldResume = !unlocked || context.state !== 'running' || audioBlocked.value || musicFailed.value;
    await context.resume();
    unlocked = context.state === 'running'; audioBlocked.value = !unlocked;
    soundGain!.gain.setValueAtTime(audioPreferences.sound ? audioPreferences.soundVolume : 0, context.currentTime);
    if (shouldResume) updateMusic();
    if (preview) playSound('turn');
    return unlocked;
  } catch { audioBlocked.value = true; return false; }
}

/** 输入场景来源，在应用生命周期内按偏好管理前后台声音；离开时释放音频。 */
export function useAudioEnvironment(musicScene: () => MusicScene): void {
  watch(musicScene, value => { scene = value; if (unlocked) updateMusic(); }, { immediate: true });
  watch(audioPreferences, () => {
    localStorage.setItem('dfw:music', audioPreferences.music ? 'on' : 'off');
    localStorage.setItem('dfw:turn-sound', audioPreferences.sound ? 'on' : 'off');
    localStorage.setItem('dfw:background-music', audioPreferences.backgroundMusic ? 'on' : 'off');
    localStorage.setItem('dfw:background-sound', audioPreferences.backgroundSound ? 'on' : 'off');
    localStorage.setItem('dfw:music-volume', String(audioPreferences.musicVolume));
    localStorage.setItem('dfw:sound-volume', String(audioPreferences.soundVolume));
    if (context && soundGain) soundGain.gain.setTargetAtTime(audioPreferences.sound ? audioPreferences.soundVolume : 0, context.currentTime, 0.02);
    if (!audioPreferences.sound || document.hidden && !audioPreferences.backgroundSound) stopSounds();
    if (unlocked) visibility();
  });
  /** 输入用户手势，启用音频，并只为可操作按钮或链接播放一次点击反馈。 */
  function gesture(event: Event): void {
    if (event instanceof KeyboardEvent && (event.repeat || !['Enter', ' '].includes(event.key))) return;
    const button = event.target instanceof Element ? event.target.closest('button, a, summary') : null;
    // 可拖动的地块在抬手确认选中后自行发声，按下时只做音频解锁。
    void enableAudio().then(() => { if (button && !button.matches(':disabled, [aria-disabled="true"], [data-sound-on-select]')) playSound('click'); });
  }
  /** 无入参，按后台偏好同步音乐与音效；仅两类后台声音都关闭时挂起设备。 */
  function visibility(): void {
    updateMusic();
    if (document.hidden && !audioPreferences.backgroundSound) stopSounds();
    if (document.hidden && !audioPreferences.backgroundMusic && !audioPreferences.backgroundSound) void context?.suspend();
    else if (unlocked) void enableAudio();
  }
  onMounted(() => {
    document.addEventListener('pointerdown', gesture); document.addEventListener('keydown', gesture);
    document.addEventListener('visibilitychange', visibility);
    audioBlocked.value = audioPreferences.music || audioPreferences.sound;
  });
  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', gesture); document.removeEventListener('keydown', gesture);
    document.removeEventListener('visibilitychange', visibility);
    clearTimeout(fadeTimer); musicGeneration++; music?.pause(); stopSounds(); void context?.close();
  });
}
