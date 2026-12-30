package app.aero.stride;

import java.util.ArrayList;
import java.util.List;

/** One writer per session. Inputs are consecutive deltas of active time and accepted movement. */
public final class Player {
    public record Split(int index, long atMs, long atMm, boolean manual) {}
    public record Frame(int index, long activeMs, long mm, long remaining, String unit, boolean done) {}
    private final Workout workout;
    private int index;
    private long progress, active, distance;

    public Player(Workout workout) { this.workout = workout; }

    public Frame frame() {
        if (index == workout.steps.size()) return new Frame(index,active,distance,0,"",true);
        var s = workout.steps.get(index);
        return new Frame(index,active,distance,s.amount()-progress,s.unit(),false);
    }
    private Split advance(boolean manual) {
        progress = 0;
        return new Split(index++,active,distance,manual);
    }
    public List<Split> feed(long ms, long mm, boolean lap) {
        if (ms < 0 || mm < 0 || (ms == 0 && mm != 0)) throw new IllegalArgumentException("delta");
        var out = new ArrayList<Split>();
        int original = index;
        while (ms > 0 && index < workout.steps.size()) {
            var step = workout.steps.get(index);
            boolean timed = step.unit().equals("ms");
            long available = timed ? ms : mm;
            long need = step.amount() - progress;
            if (available < need) {
                active += ms; distance += mm; progress += available;
                break;
            }
            // Attribute the same fraction of this sample to each axis at a boundary.
            long dt = timed ? need : Math.max(1,Math.round(ms * (double)need / mm));
            long dx = timed ? Math.round(mm * (double)need / ms) : need;
            active += dt; distance += dx;
            ms -= dt; mm -= dx;
            out.add(advance(false));
            if (ms == 0 && mm > 0 && index < workout.steps.size()) {
                distance += mm;
                if (workout.steps.get(index).unit().equals("mm")) progress += mm;
            }
        }
        // A press coinciding with an automatic lap must not skip the next rep.
        if (lap && index == original && index < workout.steps.size()) out.add(advance(true));
        return out;
    }
}
