//! Research-only seven-stage decimator for BDS16 OSR128.
//! Each stage halves the rate; every stage preserves the final PCM passband
//! through 0.99*Nyquist and rejects from that stage's post-decimation Nyquist.
//! This is an offline candidate, not wired into production.

use bds_core::dsp::{design_interpolator_for_rate, PolyphaseInterpolator};
use bds_core::modulator::{ModulatorConfig, TernaryModulator};

fn bessel_i0(x: f64) -> f64 {
    let mut sum = 1.0;
    let mut term = 1.0;
    let y = x * x / 4.0;
    for k in 1..256 {
        let k = k as f64;
        term *= y / (k * k);
        sum += term;
        if term <= sum * 1e-16 { break; }
    }
    sum
}

fn kaiser_beta(a: f64) -> f64 {
    if a > 50.0 { 0.1102 * (a - 8.7) }
    else if a >= 21.0 {
        0.5842 * (a - 21.0).powf(0.4) + 0.07886 * (a - 21.0)
    } else { 0.0 }
}

fn design_stage(sample_rate: f64, pass_hz: f64, stop_hz: f64, attenuation_db: f64) -> Vec<f64> {
    assert!(sample_rate > 0.0 && pass_hz > 0.0 && pass_hz < stop_hz && stop_hz < sample_rate / 2.0 + 1e-9);
    let delta = (stop_hz - pass_hz) / sample_rate;
    let order_f = ((attenuation_db - 8.0) / (2.285 * 2.0 * std::f64::consts::PI * delta)).ceil();
    let mut order = order_f as usize;
    if order % 2 != 0 { order += 1; }
    let mid = (order / 2) as isize;
    let cutoff = (pass_hz + stop_hz) / (2.0 * sample_rate);
    let beta = kaiser_beta(attenuation_db);
    let denom = bessel_i0(beta);
    let mut taps = Vec::with_capacity(order + 1);
    for n in 0..=order {
        let m = n as isize - mid;
        let x = m as f64;
        let sinc = if m == 0 { 2.0 * cutoff }
            else { (2.0 * std::f64::consts::PI * cutoff * x).sin() / (std::f64::consts::PI * x) };
        let normalized = x / mid.max(1) as f64;
        let window = bessel_i0(beta * (1.0 - normalized * normalized).max(0.0).sqrt()) / denom;
        taps.push(sinc * window);
    }
    let sum: f64 = taps.iter().sum();
    for tap in &mut taps { *tap /= sum; }
    taps
}

fn decimate_by_two(input: &[f64], taps: &[f64]) -> Vec<f64> {
    let mid = (taps.len() / 2) as isize;
    let output_len = (input.len() + 1) / 2;
    let mut output = vec![0.0; output_len];
    for (out_index, value) in output.iter_mut().enumerate() {
        let center = (out_index * 2) as isize;
        let mut sum = 0.0;
        for (tap_index, tap) in taps.iter().enumerate() {
            let source_index = center + tap_index as isize - mid;
            if source_index >= 0 && (source_index as usize) < input.len() {
                sum += tap * input[source_index as usize];
            }
        }
        *value = sum;
    }
    output
}

fn response_db(taps: &[f64], sample_rate: f64, frequency: f64) -> f64 {
    let mid = (taps.len() / 2) as f64;
    let mut real = 0.0;
    let mut imag = 0.0;
    for (index, tap) in taps.iter().enumerate() {
        let phase = -2.0 * std::f64::consts::PI * frequency
            * (index as f64 - mid) / sample_rate;
        real += tap * phase.cos();
        imag += tap * phase.sin();
    }
    20.0 * real.hypot(imag).max(1e-30).log10()
}

fn measure_amplitude(samples: &[f64], rate: f64, frequency: f64, margin: usize) -> f64 {
    let end = samples.len().saturating_sub(margin);
    let count = end.saturating_sub(margin);
    let (mut real, mut imag) = (0.0, 0.0);
    for n in margin..end {
        let phase = 2.0 * std::f64::consts::PI * frequency * n as f64 / rate;
        real += samples[n] * phase.cos();
        imag += samples[n] * phase.sin();
    }
    2.0 * real.hypot(imag) / count.max(1) as f64
}

#[test]
#[ignore = "offline seven-stage decimator research; run in dedicated CI step"]
fn bds16_seven_stage_decimator_preserves_music_band_and_reports_cost() {
    const OSR: usize = 128;
    const RATE: f64 = 44_100.0;
    const FRAMES: usize = 4096;
    const TONE_HZ: f64 = 21_500.0;
    const AMP: f64 = 0.85;
    const ATTENUATION_DB: f64 = 80.0;

    // Compare multiple stable feedback candidates. The multistage chain is
    // evaluated as a decimator: its output must match the symbol-stream
    // fundamental. It must not be judged against unity before the modulator's
    // own transfer has been characterized.
    let candidates = [
        ("D-0.00-1.00", 0.00, 1.00),
        ("B-0.25-0.75", 0.25, 0.75),
        ("sum1-0.10-0.90", 0.10, 0.90),
        ("sum1-0.50-0.50", 0.50, 0.50),
    ];

    for (name, feedback_1, feedback_2) in candidates {
        let input: Vec<f64> = (0..FRAMES)
            .map(|n| AMP * (2.0 * std::f64::consts::PI * TONE_HZ * n as f64 / RATE).sin())
            .collect();
        let design = design_interpolator_for_rate(OSR, RATE as u32, None, None, ATTENUATION_DB).unwrap();
        let mut interpolator = PolyphaseInterpolator::new(&design.taps, OSR).unwrap();
        let high_rate = interpolator.process(&input).unwrap();
        let mut modulator = TernaryModulator::new(ModulatorConfig {
            name: "BDS16-OSR128-MULTISTAGE-DECIMATOR-RESEARCH",
            osr: OSR as u16,
            feedback_1,
            feedback_2,
            state_limit: 32.0,
        }).unwrap();
        let symbols = modulator.process(&high_rate).unwrap();
        assert_eq!(symbols.len(), FRAMES * OSR);

        let mut stage_rate = RATE * OSR as f64;
        let mut stage_input = symbols.iter().map(|&v| v as f64).collect::<Vec<_>>();
        let mut total_taps = 0usize;
        let mut total_macs = 0u64;
        let mut stage_report = Vec::new();
        let mut cascade_gain_db = 0.0;
        for stage in 0..7 {
            let stop_hz = stage_rate / 4.0;
            let taps = design_stage(stage_rate, 0.99 * RATE / 2.0, stop_hz, ATTENUATION_DB);
            let gain_db = response_db(&taps, stage_rate, TONE_HZ);
            cascade_gain_db += gain_db;
            total_taps += taps.len();
            total_macs += (stage_input.len() as u64) * (taps.len() as u64);
            stage_report.push(format!(
                "stage{}:rate={:.0},taps={},tone_gain_db={:.4}",
                stage + 1, stage_rate, taps.len(), gain_db
            ));
            stage_input = decimate_by_two(&stage_input, &taps);
            stage_rate /= 2.0;
        }
        assert_eq!(stage_input.len(), FRAMES, "decimator must return exact PCM frame count");

        let source_amp = measure_amplitude(&input, RATE, TONE_HZ, 256);
        let symbol_amp = measure_amplitude(
            &symbols.iter().map(|&v| v as f64).collect::<Vec<_>>(),
            RATE * OSR as f64, TONE_HZ, OSR * 256,
        );
        let decoded_amp = measure_amplitude(&stage_input, RATE, TONE_HZ, 256);
        let modulator_gain_db = 20.0 * (symbol_amp / source_amp).log10();
        let decoded_vs_symbol_db = 20.0 * (decoded_amp / symbol_amp).log10();
        let state_peak = modulator.stats().peak_state_1.max(modulator.stats().peak_state_2);

        eprintln!(
            "BDS16_MULTISTAGE_DECIMATOR candidate={name} a1={feedback_1:.3} a2={feedback_2:.3} stages=7 total_taps={total_taps} estimated_macs={total_macs} source_amp={source_amp:.6} symbol_amp={symbol_amp:.6} decoded_amp={decoded_amp:.6} modulator_gain_db={modulator_gain_db:.4} decimator_error_db={decoded_vs_symbol_db:.4} filter_cascade_gain_db={cascade_gain_db:.4} state_peak={state_peak:.6} overloads={} details=[{}]",
            modulator.stats().overload_count, stage_report.join(";")
        );
        assert!(modulator_gain_db.is_finite() && decoded_vs_symbol_db.is_finite());
        assert_eq!(modulator.stats().overload_count, 0, "{name}: modulator overload");
        assert!(state_peak < 32.0, "{name}: state bound");
        // The decimator must recover the actual symbol-stream fundamental
        // without folding shaped out-of-band energy into the audio band.
        assert!(decoded_vs_symbol_db.abs() < 0.25,
            "{name}: decimator differs from symbol fundamental by {decoded_vs_symbol_db:.4} dB");
    }
}
