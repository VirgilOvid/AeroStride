package app.aero.stride;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Stable interchange with the TypeScript compiler. Milliseconds or millimetres. */
public final class Workout {
    public record Step(String phase, String unit, long amount, String target) {}
    public final List<Step> steps;
    public final String wire;
    public Workout(String wire) {
        if (wire == null || wire.length() > 32000) throw new IllegalArgumentException("workout");
        var items = new ArrayList<Step>();
        String[] parts = wire.split(";", -1);
        if (!parts[0].matches("v1:[a-zA-Z0-9_-]{1,64}:[1-9][0-9]{0,5}") ||
            parts.length < 2 || parts.length > 257) throw new IllegalArgumentException("header");
        for (int i=1; i<parts.length; i++) {
            String[] f = parts[i].split(",", -1);
            if (f.length != 4 || !f[0].matches("warmup|work|recover|walk|drill|cooldown") ||
                !f[1].matches("ms|mm") || !f[2].matches("[1-9][0-9]{0,7}") ||
                !f[3].matches("[a-z0-9_-]{1,40}")) throw new IllegalArgumentException("step");
            long amount = Long.parseLong(f[2]);
            if (amount < 1000 || amount > (f[1].equals("ms") ? 86400000 : 50000000))
                throw new IllegalArgumentException("step limits");
            items.add(new Step(f[0], f[1], amount, f[3]));
        }
        steps = Collections.unmodifiableList(items);
        this.wire = wire;
    }
}
