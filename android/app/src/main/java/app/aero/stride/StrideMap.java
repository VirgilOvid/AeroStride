package app.aero.stride;

import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

/** Separate activity owns map lifecycle. Only start it after an explicit map request. */
@CapacitorPlugin(name="StrideMap")
public final class StrideMap extends Plugin {
    @PluginMethod public void show(PluginCall call) {
        if (!BuildConfig.MAPS_ENABLED) { call.reject("Google Maps is not configured."); return; }
        boolean edit = call.getBoolean("edit",false);
        try {
            JSONArray coords = call.getArray("coords");
            int n = coords.length();
            if (n<1 || n>(edit ? 30 : 20000)) throw new IllegalArgumentException();
            // Bound Binder payload. Only the preview is sampled, never the saved course.
            int count = Math.min(n,3000);
            double[] pairs = new double[count*2];
            for (int i=0;i<count;i++) {
                JSONArray p = coords.getJSONArray((int)((long)i*(n-1)/Math.max(1,count-1)));
                double lon=p.getDouble(0), lat=p.getDouble(1);
                if (!(Math.abs(lat)<=90 && Math.abs(lon)<=180)) throw new IllegalArgumentException();
                pairs[2*i]=lat;
                pairs[2*i+1]=lon;
            }
            Intent intent = new Intent(getActivity(), CourseMapActivity.class)
                .putExtra("pairs",pairs).putExtra("edit",edit);
            startActivityForResult(call,intent,"picked");
        } catch(Exception e) { call.reject("Could not open the course. Check Google Play services."); }
    }

    @ActivityCallback private void picked(PluginCall call, ActivityResult result) {
        if(call==null)return;
        JSObject answer = new JSObject();
        if(result.getResultCode()==Activity.RESULT_OK && result.getData()!=null) {
            double[] pairs=result.getData().getDoubleArrayExtra("pairs");
            if(pairs!=null) {
                JSArray pins=new JSArray();
                for(int i=0;i<pairs.length;i+=2) {
                    JSObject p=new JSObject();
                    p.put("lat",pairs[i]);
                    p.put("lon",pairs[i+1]);
                    p.put("gap",false);
                    pins.put(p);
                }
                answer.put("points",pins);
            }
        }
        call.resolve(answer);
    }
}
