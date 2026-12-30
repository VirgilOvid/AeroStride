package app.aero.stride;

import java.util.ArrayList;
import java.util.List;

/** Bluetooth HRS 0x180D / 0x2A37. Optional fields never establish ECG provenance. */
public record HeartRate(int bpm, Boolean contact, Integer energyKj, List<Double> rrMs,
                        boolean malformedTail) {
    private static int word(byte[] b, int i) {
        return (b[i] & 255) | ((b[i + 1] & 255) << 8);
    }
    public boolean usable() {
        return !Boolean.FALSE.equals(contact) && bpm >= 25 && bpm <= 240;
    }
    public static HeartRate parse(byte[] bytes) {
        if (bytes == null || bytes.length < 2) return null;
        int flags = bytes[0] & 255;
        int pos = 2 + (flags & 1);
        if (bytes.length < pos) return null;
        int bpm = pos == 3 ? word(bytes, 1) : bytes[1] & 255;
        Boolean contact = (flags & 4) == 0 ? null : (flags & 2) != 0;
        Integer energy = null;
        boolean invalid = false;
        if ((flags & 8) != 0) {
            if (pos + 2 > bytes.length) invalid = true;
            else energy = word(bytes, pos);
            pos += 2;
        }
        var rr = new ArrayList<Double>();
        if ((flags & 16) != 0) {
            if (pos + 2 > bytes.length) invalid = true;
            while (pos + 2 <= bytes.length) {
                int raw = word(bytes, pos);
                if (raw == 0) invalid = true;
                else rr.add(raw * 1000.0 / 1024);
                pos += 2;
            }
        }
        invalid |= pos != bytes.length;
        return new HeartRate(bpm, contact, energy, java.util.Collections.unmodifiableList(rr), invalid);
    }
}
