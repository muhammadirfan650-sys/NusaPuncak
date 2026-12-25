export interface HeartRateZoneInfo {
  zone: 1 | 2 | 3 | 4 | 5;
  label: string;
  advice: string;
}

/**
 * Parses a standard Bluetooth SIG Heart Rate Measurement characteristic (0x2A37) payload.
 * Bit 0 of flags byte: 0 = UINT8 BPM at byte 1, 1 = UINT16 little-endian BPM at bytes 1..2.
 */
export function parseHeartRateMeasurement(data: DataView): number | null {
  if (data.byteLength < 2) return null;
  const flags = data.getUint8(0);
  const is16Bit = (flags & 0x01) === 1;
  if (is16Bit) {
    if (data.byteLength < 3) return null;
    const bpm = data.getUint16(1, true);
    return bpm >= 30 && bpm <= 240 ? bpm : null;
  }
  const bpm = data.getUint8(1);
  return bpm >= 30 && bpm <= 240 ? bpm : null;
}

/**
 * Classifies live BPM into an Indonesian hiking exertion zone (based on ~190 BPM nominal max HR).
 */
export function classifyHeartRateZone(bpm: number): HeartRateZoneInfo {
  if (bpm < 114) {
    return { zone: 1, label: 'Z1 Pemulihan', advice: 'Ritme santai, ideal untuk pemanasan atau istirahat.' };
  }
  if (bpm < 133) {
    return { zone: 2, label: 'Z2 Aerobik Ideal', advice: 'Pace hemat energi terbaik untuk tanjakan panjang.' };
  }
  if (bpm < 152) {
    return { zone: 3, label: 'Z3 Tempo Tanjakan', advice: 'Stabilkan napas, jadwalkan minum tiap 20 menit.' };
  }
  if (bpm < 171) {
    return { zone: 4, label: 'Z4 Ambang Tinggi', advice: 'Beban tinggi di elevasi; perlambat langkah jika pusing.' };
  }
  return { zone: 5, label: 'Z5 Maksimal', advice: 'Berhenti sejenak untuk menurunkan detak jantung.' };
}

export function isWebBluetoothSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'bluetooth' in navigator &&
    typeof (navigator as Navigator & { bluetooth?: { requestDevice?: unknown } }).bluetooth?.requestDevice === 'function'
  );
}

export interface GarminHrConnection {
  deviceName: string;
  disconnect: () => void;
}

/**
 * Connects via Web Bluetooth to a Garmin Forerunner 165 (or any BLE Heart Rate Broadcaster)
 * using the standard GATT Heart Rate Service (0x180D) & Measurement Characteristic (0x2A37).
 */
export async function connectGarminHeartRate(
  onBpm: (bpm: number) => void,
  onDisconnect: () => void
): Promise<GarminHrConnection> {
  if (!isWebBluetoothSupported()) {
    throw new Error(
      'Browser ini belum mendukung Web Bluetooth. Gunakan Google Chrome atau Edge di Android/Desktop untuk menerima Broadcast Detak Jantung Garmin 165.'
    );
  }

  const bt = (navigator as unknown as {
    bluetooth: {
      requestDevice: (options: unknown) => Promise<any>;
    };
  }).bluetooth;

  const device = await bt.requestDevice({
    filters: [{ services: [0x180d] }],
    optionalServices: [0x180d, 0x180f],
  });

  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(0x180d);
  const characteristic = await service.getCharacteristic(0x2a37);

  const handleValueChanged = (event: Event) => {
    const target = event.target as { value?: DataView } | null;
    if (!target?.value) return;
    const bpm = parseHeartRateMeasurement(target.value);
    if (bpm !== null) {
      onBpm(bpm);
    }
  };

  await characteristic.startNotifications();
  characteristic.addEventListener('characteristicvaluechanged', handleValueChanged);
  device.addEventListener('gattserverdisconnected', onDisconnect);

  return {
    deviceName: device.name || 'Garmin Forerunner 165',
    disconnect: () => {
      try {
        characteristic.removeEventListener('characteristicvaluechanged', handleValueChanged);
        device.removeEventListener('gattserverdisconnected', onDisconnect);
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      } catch {
        // Ignore cleanup errors on already-disconnected device
      }
      onDisconnect();
    },
  };
}
