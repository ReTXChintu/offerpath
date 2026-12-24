//! Practice call's audio (docs/practice-call.md): both sides of a WhatsApp or
//! Teams call on separate channels, so no voiceprint and no diarization are
//! needed. The default output device, captured by WASAPI loopback, is the
//! friend (the call app plays them); the default microphone is the user.
//!
//! Both are captured here, on one clock, downmixed to mono, resampled to
//! 24 kHz and sent to the webview as PCM16 little-endian in ~100 ms chunks
//! over a Tauri channel, each chunk's first byte saying whose it is (0 the
//! friend, 1 the user). The webview streams each side to its own OpenAI
//! transcription session.
//!
//! WASAPI loopback delivers nothing while nothing plays, so the friend's side
//! is topped up with silence to stay in real time: OpenAI's voice detection
//! needs the quiet to end a turn.
//!
//! Windows only for now; elsewhere `practice_call_support` says so.

use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::State;

/// The sample rate OpenAI's transcription sessions take (PCM16, mono).
pub const TARGET_RATE: u32 = 24_000;
/// Samples per chunk sent to the webview: 100 ms.
pub const CHUNK_SAMPLES: usize = (TARGET_RATE / 10) as usize;
/// The first byte of a chunk: the friend's side (system audio).
pub const TAG_FRIEND: u8 = 0;
/// The first byte of a chunk: the user's side (the microphone).
pub const TAG_YOU: u8 = 1;

/// The friend's side is topped up with silence once it's this far behind (samples).
pub const SILENCE_AFTER: u64 = (TARGET_RATE as u64) * 3 / 10;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct CallSupport {
    pub supported: bool,
    pub reason: Option<String>,
}

/// Interleaved frames of `channels` samples to mono, by averaging.
pub fn downmix(interleaved: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return interleaved.to_vec();
    }
    interleaved
        .chunks(channels)
        .map(|frame| frame.iter().sum::<f32>() / frame.len() as f32)
        .collect()
}

/// A streaming linear resampler to `TARGET_RATE`. Between blocks it keeps
/// the input it hasn't finished with, so the output has no seams. When
/// shrinking by two or more, each output sample averages the input it spans
/// (a cheap low-pass against aliasing).
#[derive(Debug, Clone)]
pub struct Resampler {
    /// Input samples per output sample.
    step: f64,
    /// Input not used up yet.
    carry: Vec<f32>,
    /// Where the next output sample sits in `carry ++ input`.
    pos: f64,
}

impl Resampler {
    pub fn new(from: u32) -> Self {
        Self {
            step: f64::from(from.max(1)) / f64::from(TARGET_RATE),
            carry: Vec::new(),
            pos: 0.0,
        }
    }

    pub fn push(&mut self, input: &[f32]) -> Vec<f32> {
        if (self.step - 1.0).abs() < f64::EPSILON {
            return input.to_vec();
        }
        let mut buf = std::mem::take(&mut self.carry);
        buf.extend_from_slice(input);
        let len = buf.len();
        let mut out = Vec::with_capacity((input.len() as f64 / self.step) as usize + 2);
        if self.step >= 2.0 {
            while self.pos + self.step <= len as f64 {
                let start = self.pos.floor() as usize;
                let end = ((self.pos + self.step).floor() as usize).clamp(start + 1, len);
                let span = &buf[start..end];
                out.push(span.iter().sum::<f32>() / span.len() as f32);
                self.pos += self.step;
            }
        } else {
            while (self.pos.floor() as usize) + 1 < len {
                let i = self.pos.floor() as usize;
                let frac = (self.pos - i as f64) as f32;
                out.push(buf[i] + (buf[i + 1] - buf[i]) * frac);
                self.pos += self.step;
            }
        }
        let keep = (self.pos.floor() as usize).min(len.saturating_sub(1));
        self.carry = buf.split_off(keep.min(len));
        self.pos -= keep as f64;
        out
    }
}

/// Samples in [-1, 1] as little-endian PCM16 (clamped).
pub fn to_pcm16(samples: &[f32], out: &mut Vec<u8>) {
    for s in samples {
        let v = (s.clamp(-1.0, 1.0) * 32767.0).round() as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
}

/// Collects 24 kHz samples into tagged 100 ms chunks.
#[derive(Debug, Clone)]
pub struct Chunker {
    tag: u8,
    buffer: Vec<f32>,
}

impl Chunker {
    pub fn new(tag: u8) -> Self {
        Self {
            tag,
            buffer: Vec::with_capacity(CHUNK_SAMPLES * 2),
        }
    }

    /// Every complete chunk `samples` completes: the tag, then PCM16.
    pub fn push(&mut self, samples: &[f32]) -> Vec<Vec<u8>> {
        self.buffer.extend_from_slice(samples);
        let mut chunks = Vec::new();
        while self.buffer.len() >= CHUNK_SAMPLES {
            let rest = self.buffer.split_off(CHUNK_SAMPLES);
            chunks.push(tagged(self.tag, &self.buffer));
            self.buffer = rest;
        }
        chunks
    }
}

/// One chunk: the side's tag, then the samples as PCM16.
pub fn tagged(tag: u8, samples: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(1 + samples.len() * 2);
    out.push(tag);
    to_pcm16(samples, &mut out);
    out
}

/// How many silent chunks bring the friend's side back to real time: none
/// until it's `SILENCE_AFTER` behind, then enough to be within one chunk.
pub fn silence_chunks(expected: u64, sent: u64) -> u64 {
    let behind = expected.saturating_sub(sent);
    if behind < SILENCE_AFTER {
        return 0;
    }
    behind.saturating_sub(CHUNK_SAMPLES as u64) / CHUNK_SAMPLES as u64
}

// ---- Commands -------------------------------------------------------------

/// The capture running now, if any.
#[derive(Default)]
pub struct CallCapture(Mutex<Option<capture::Running>>);

/// Whether this computer can hear a call.
#[tauri::command]
pub fn practice_call_support() -> CallSupport {
    capture::support()
}

/// Starts capturing both sides into `channel` (a running capture is stopped first).
#[tauri::command]
pub fn practice_call_start(
    state: State<'_, CallCapture>,
    channel: Channel<InvokeResponseBody>,
) -> Result<(), String> {
    let mut slot = state
        .0
        .lock()
        .map_err(|_| "The audio capture is stuck.".to_string())?;
    if let Some(old) = slot.take() {
        old.stop();
    }
    *slot = Some(capture::start(channel)?);
    Ok(())
}

/// Stops the capture; nothing more is sent.
#[tauri::command]
pub fn practice_call_stop(state: State<'_, CallCapture>) {
    if let Ok(mut slot) = state.0.lock() {
        if let Some(running) = slot.take() {
            running.stop();
        }
    }
}

#[cfg(not(windows))]
mod capture {
    use super::{CallSupport, Channel, InvokeResponseBody};

    pub struct Running;

    impl Running {
        pub fn stop(self) {}
    }

    pub fn support() -> CallSupport {
        CallSupport {
            supported: false,
            reason: Some("Practice call needs Windows for now.".into()),
        }
    }

    pub fn start(_channel: Channel<InvokeResponseBody>) -> Result<Running, String> {
        Err("Practice call needs Windows for now.".into())
    }
}

#[cfg(windows)]
mod capture {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{mpsc, Arc};
    use std::thread::JoinHandle;
    use std::time::{Duration, Instant};

    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{SampleFormat, SizedSample, Stream, StreamConfig};

    use super::{
        downmix, silence_chunks, tagged, CallSupport, Channel, Chunker, InvokeResponseBody,
        Resampler, CHUNK_SAMPLES, TAG_FRIEND, TAG_YOU, TARGET_RATE,
    };

    pub struct Running {
        stop: mpsc::Sender<()>,
        thread: Option<JoinHandle<()>>,
    }

    impl Running {
        pub fn stop(mut self) {
            let _ = self.stop.send(());
            if let Some(t) = self.thread.take() {
                let _ = t.join();
            }
        }
    }

    pub fn support() -> CallSupport {
        let host = cpal::default_host();
        let reason = if host.default_output_device().is_none() {
            Some("No speakers or headphones were found to listen to the call.".into())
        } else if host.default_input_device().is_none() {
            Some("No microphone was found.".into())
        } else {
            None
        };
        CallSupport {
            supported: reason.is_none(),
            reason,
        }
    }

    /// One side's processing, from the device's samples to tagged chunks.
    struct Side {
        channels: usize,
        resampler: Resampler,
        chunker: Chunker,
        out: Channel<InvokeResponseBody>,
        /// 24 kHz samples sent on this side.
        sent: Arc<AtomicU64>,
        /// The webview went away: stop.
        gone: Arc<AtomicBool>,
    }

    impl Side {
        fn push(&mut self, interleaved: &[f32]) {
            let mono = downmix(interleaved, self.channels);
            let resampled = self.resampler.push(&mono);
            for chunk in self.chunker.push(&resampled) {
                if self.out.send(InvokeResponseBody::Raw(chunk)).is_err() {
                    self.gone.store(true, Ordering::Relaxed);
                    return;
                }
                self.sent.fetch_add(CHUNK_SAMPLES as u64, Ordering::Relaxed);
            }
        }
    }

    fn build<T>(
        device: &cpal::Device,
        config: &StreamConfig,
        mut side: Side,
    ) -> Result<Stream, String>
    where
        T: SizedSample + Send + 'static,
        f32: cpal::FromSample<T>,
    {
        device
            .build_input_stream::<T, _, _>(
                *config,
                move |data: &[T], _| {
                    let samples: Vec<f32> = data
                        .iter()
                        .map(|s| <f32 as cpal::FromSample<T>>::from_sample_(*s))
                        .collect();
                    side.push(&samples);
                },
                |e| tracing::warn!(error = %e, "practice call audio"),
                None,
            )
            .map_err(|e| e.to_string())
    }

    fn open(
        device: &cpal::Device,
        loopback: bool,
        tag: u8,
        out: &Channel<InvokeResponseBody>,
        sent: Arc<AtomicU64>,
        gone: Arc<AtomicBool>,
    ) -> Result<Stream, String> {
        // Loopback uses the output device's own format, as an input.
        let supported = if loopback {
            device.default_output_config()
        } else {
            device.default_input_config()
        }
        .map_err(|e| e.to_string())?;
        let format = supported.sample_format();
        let config: StreamConfig = supported.config();
        let side = Side {
            channels: usize::from(config.channels.max(1)),
            resampler: Resampler::new(config.sample_rate),
            chunker: Chunker::new(tag),
            out: out.clone(),
            sent,
            gone,
        };
        match format {
            SampleFormat::F32 => build::<f32>(device, &config, side),
            SampleFormat::I16 => build::<i16>(device, &config, side),
            SampleFormat::I32 => build::<i32>(device, &config, side),
            SampleFormat::U16 => build::<u16>(device, &config, side),
            other => Err(format!(
                "The audio device uses a format Offerpath can't read ({other})."
            )),
        }
    }

    pub fn start(out: Channel<InvokeResponseBody>) -> Result<Running, String> {
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();
        let thread = std::thread::Builder::new()
            .name("practice-call-audio".into())
            .spawn(move || run(out, stop_rx, ready_tx))
            .map_err(|e| e.to_string())?;
        match ready_rx.recv_timeout(Duration::from_secs(10)) {
            Ok(Ok(())) => Ok(Running {
                stop: stop_tx,
                thread: Some(thread),
            }),
            Ok(Err(message)) => {
                let _ = thread.join();
                Err(message)
            }
            Err(_) => {
                let _ = stop_tx.send(());
                Err("The audio devices didn't start in time.".into())
            }
        }
    }

    /// The capture thread: both streams live here until stopped.
    fn run(
        out: Channel<InvokeResponseBody>,
        stop: mpsc::Receiver<()>,
        ready: mpsc::Sender<Result<(), String>>,
    ) {
        let host = cpal::default_host();
        let Some(speakers) = host.default_output_device() else {
            let _ = ready.send(Err(
                "No speakers or headphones were found to listen to the call.".into(),
            ));
            return;
        };
        let Some(mic) = host.default_input_device() else {
            let _ = ready.send(Err("No microphone was found.".into()));
            return;
        };
        let friend_sent = Arc::new(AtomicU64::new(0));
        let gone = Arc::new(AtomicBool::new(false));
        let streams = open(&speakers, true, TAG_FRIEND, &out, friend_sent.clone(), gone.clone())
            .map_err(|e| format!("Offerpath can't hear the computer's sound: {e}"))
            .and_then(|friend| {
                open(&mic, false, TAG_YOU, &out, Arc::new(AtomicU64::new(0)), gone.clone())
                    .map_err(|e| {
                        format!(
                            "Offerpath can't use the microphone: {e}. Check Settings → Privacy & security → Microphone."
                        )
                    })
                    .map(|you| (friend, you))
            })
            .and_then(|(friend, you)| {
                friend.play().map_err(|e| e.to_string())?;
                you.play().map_err(|e| e.to_string())?;
                Ok((friend, you))
            });
        let streams = match streams {
            Ok(s) => s,
            Err(message) => {
                let _ = ready.send(Err(message));
                return;
            }
        };
        let _ = ready.send(Ok(()));
        let started = Instant::now();
        let silence = tagged(TAG_FRIEND, &[0.0; CHUNK_SAMPLES]);
        while let Err(mpsc::RecvTimeoutError::Timeout) =
            stop.recv_timeout(Duration::from_millis(100))
        {
            if gone.load(Ordering::Relaxed) {
                break;
            }
            // Nothing playing: loopback is quiet, so send the quiet ourselves.
            let expected = (started.elapsed().as_secs_f64() * f64::from(TARGET_RATE)) as u64;
            for _ in 0..silence_chunks(expected, friend_sent.load(Ordering::Relaxed)) {
                if out.send(InvokeResponseBody::Raw(silence.clone())).is_err() {
                    gone.store(true, Ordering::Relaxed);
                    break;
                }
                friend_sent.fetch_add(CHUNK_SAMPLES as u64, Ordering::Relaxed);
            }
        }
        drop(streams);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downmixes_by_averaging() {
        assert_eq!(downmix(&[1.0, 0.0, 0.5, 0.5], 2), vec![0.5, 0.5]);
        assert_eq!(downmix(&[0.25, 0.5], 1), vec![0.25, 0.5]);
    }

    #[test]
    fn resamples_48k_to_24k_seamlessly_across_blocks() {
        let input: Vec<f32> = (0..4_800).map(|i| i as f32 / 4_800.0).collect();
        let whole = Resampler::new(48_000).push(&input);
        let mut r = Resampler::new(48_000);
        let mut parts = r.push(&input[..1_234]);
        parts.extend(r.push(&input[1_234..]));
        assert_eq!(whole.len(), 2_400);
        assert!((parts.len() as i64 - 2_400).abs() <= 1);
        for (a, b) in whole.iter().zip(parts.iter()) {
            assert!((a - b).abs() < 1e-3, "{a} vs {b}");
        }
        // A ramp stays a ramp.
        assert!(whole.windows(2).all(|w| w[1] >= w[0]));
    }

    #[test]
    fn resamples_44_1k_to_the_right_length() {
        let input = vec![0.5_f32; 44_100];
        let mut r = Resampler::new(44_100);
        let mut total = 0;
        for block in input.chunks(441) {
            let out = r.push(block);
            assert!(out.iter().all(|s| (s - 0.5).abs() < 1e-6));
            total += out.len();
        }
        assert!((total as i64 - 24_000).abs() <= 2, "{total}");
    }

    #[test]
    fn passes_24k_through() {
        assert_eq!(Resampler::new(24_000).push(&[0.1, 0.2]), vec![0.1, 0.2]);
    }

    #[test]
    fn chunks_are_tagged_pcm16_of_100_ms() {
        let mut c = Chunker::new(TAG_YOU);
        assert!(c.push(&vec![0.0; CHUNK_SAMPLES - 1]).is_empty());
        let chunks = c.push(&[1.0, -1.0]);
        assert_eq!(chunks.len(), 1);
        assert_eq!(chunks[0].len(), 1 + CHUNK_SAMPLES * 2);
        assert_eq!(chunks[0][0], TAG_YOU);
        let last = i16::from_le_bytes([
            chunks[0][chunks[0].len() - 2],
            chunks[0][chunks[0].len() - 1],
        ]);
        assert_eq!(last, 32_767);
        // The sample left over starts the next chunk.
        let next = c.push(&vec![0.0; CHUNK_SAMPLES - 1]);
        assert_eq!(next.len(), 1);
        assert_eq!(i16::from_le_bytes([next[0][1], next[0][2]]), -32_767);
    }

    #[test]
    fn tops_up_the_friend_side_only_when_it_falls_behind() {
        assert_eq!(silence_chunks(10_000, 9_000), 0);
        assert_eq!(silence_chunks(24_000, 0), 9);
        assert_eq!(silence_chunks(0, 24_000), 0);
    }

    #[test]
    fn says_why_not_where_it_cannot_listen() {
        let support = practice_call_support();
        if !cfg!(windows) {
            assert!(!support.supported);
            assert_eq!(
                support.reason.as_deref(),
                Some("Practice call needs Windows for now.")
            );
        }
    }
}
