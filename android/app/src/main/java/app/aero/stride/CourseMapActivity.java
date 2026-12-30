package app.aero.stride;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.google.android.gms.maps.CameraUpdateFactory;
import com.google.android.gms.maps.GoogleMap;
import com.google.android.gms.maps.SupportMapFragment;
import com.google.android.gms.maps.model.LatLng;
import com.google.android.gms.maps.model.LatLngBounds;
import com.google.android.gms.maps.model.MarkerOptions;
import com.google.android.gms.maps.model.PolylineOptions;
import java.util.ArrayList;

public final class CourseMapActivity extends AppCompatActivity {
    private final ArrayList<LatLng> pins=new ArrayList<>();
    private TextView label;
    private GoogleMap map;
    private boolean edit;
    private Button undo,done;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        edit=getIntent().getBooleanExtra("edit",false);
        double[] pairs=state==null?getIntent().getDoubleArrayExtra("pairs"):state.getDoubleArray("pins");
        if(!BuildConfig.MAPS_ENABLED || pairs==null || pairs.length<2){ finish();return; }
        for(int i=0;i<pairs.length;i+=2)pins.add(new LatLng(pairs[i],pairs[i+1]));
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.BLACK);
        ViewCompat.setOnApplyWindowInsetsListener(root,(v,wi)->{
            var edges=wi.getInsets(WindowInsetsCompat.Type.systemBars()|WindowInsetsCompat.Type.displayCutout());
            v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
            return wi;
        });
        label=new TextView(this);
        label.setText("LOADING MAP…");
        label.setGravity(Gravity.CENTER);
        label.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);
        label.setTextColor(Color.WHITE);
        root.addView(label,-1,dp(54));
        FrameLayout holder=new FrameLayout(this);
        holder.setId(R.id.course_map);
        root.addView(holder,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout bar=new LinearLayout(this);
        button(bar,edit?"Cancel":"Back",v->finish());
        if(edit){
            undo=button(bar,"Undo",v->{if(pins.size()>1){pins.remove(pins.size()-1);draw();}});
            done=button(bar,"Use pins",v->{
                setResult(RESULT_OK,new Intent().putExtra("pairs",pairs()));
                finish();
            });
            undo.setEnabled(false);
            done.setBackgroundColor(0xff205ee7);
        }
        root.addView(bar,-1,dp(64));
        setContentView(root);
        var fragments=getSupportFragmentManager();
        SupportMapFragment fragment=(SupportMapFragment)fragments.findFragmentById(R.id.course_map);
        if(fragment==null){
            fragment=SupportMapFragment.newInstance();
            fragments.beginTransaction().add(R.id.course_map,fragment).commitNow();
        }
        fragment.getMapAsync(google->{
            if(isFinishing()||isDestroyed())return;
            map=google;
            map.getUiSettings().setMapToolbarEnabled(false);
            map.getUiSettings().setZoomControlsEnabled(true);
            if(edit)map.setOnMapClickListener(point->{
                if(pins.size()<30 && Math.abs(point.latitude)<=85 && !point.equals(pins.get(pins.size()-1))){
                    pins.add(point);
                    draw();
                }
            });
            draw();
            if(state==null) holder.post(()->{
                if(isFinishing()||isDestroyed()||holder.getWidth()<dp(80)||holder.getHeight()<dp(80))return;
                LatLngBounds.Builder bounds=new LatLngBounds.Builder();
                for(LatLng p:pins)bounds.include(p);
                map.moveCamera(pins.size()==1 ? CameraUpdateFactory.newLatLngZoom(pins.get(0),15) :
                    CameraUpdateFactory.newLatLngBounds(bounds.build(),holder.getWidth(),holder.getHeight(),dp(34)));
            });
        });
    }
    private void draw(){
        map.clear();
        if(pins.size()>1)map.addPolyline(new PolylineOptions().addAll(pins).color(0xff205ee7).width(dp(4)));
        for(int i=0;i<pins.size();i++){
            if(edit||i==0||i==pins.size()-1)
                map.addMarker(new MarkerOptions().position(pins.get(i)).title(i==0?"Start":edit?"Pin "+(i+1):"Finish"));
        }
        label.setText(edit?(pins.size()==30?"PIN LIMIT":"TAP TO ADD") + "  ·  "+pins.size()+" / 30":"COURSE PREVIEW");
        if(edit)undo.setEnabled(pins.size()>1);
    }
    private double[] pairs(){
        double[] out=new double[pins.size()*2];
        for(int i=0;i<pins.size();i++){out[2*i]=pins.get(i).latitude;out[2*i+1]=pins.get(i).longitude;}
        return out;
    }
    @Override protected void onSaveInstanceState(Bundle out){
        out.putDoubleArray("pins",pairs());
        super.onSaveInstanceState(out);
    }
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private Button button(LinearLayout bar,String text,View.OnClickListener listener){
        Button b=new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(0xff18191d);
        b.setOnClickListener(listener);
        bar.addView(b,new LinearLayout.LayoutParams(0,-1,1));
        return b;
    }
}
