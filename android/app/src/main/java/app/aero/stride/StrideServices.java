package app.aero.stride;

import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.net.URL;
import java.time.LocalDate;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Only named operations cross the bridge. Tokens never return to JavaScript. */
@CapacitorPlugin(name="StrideServices")
public final class StrideServices extends Plugin {
    private static final String AERO = "https://accounts-production-4ac6ff4e.up.railway.app/v1/";
    private static final String ICU = "https://intervals.icu/api/v1/athlete/0/activities";
    private final ExecutorService queue = Executors.newSingleThreadExecutor();
    private KeyVault account, intervals, coach;
    @Override public void load() {
        account = new KeyVault(getContext(), "account");
        intervals = new KeyVault(getContext(), "intervals");
        coach = new KeyVault(getContext(), "coach");
    }
    @Override protected void handleOnDestroy() { queue.shutdownNow(); }

    private static class Notice extends Exception {
        Notice(String msg) { super(msg); }
    }
    private static String request(String url, String verb, String header, String token, JSONObject body) throws Exception {
        HttpsURLConnection c = (HttpsURLConnection)new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(url.endsWith("/v1/routes") ? 48000 : 20000);
            c.setRequestMethod(verb);
            c.setRequestProperty("Accept","application/json");
            if(token!=null)c.setRequestProperty(header,token);
            if(body!=null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type","application/json");
                try(var out=c.getOutputStream()){out.write(body.toString().getBytes(UTF_8));}
            }
            int code=c.getResponseCode();
            if(code==422) throw new Notice("No close loop found. Try a different distance or starting point.");
            if(code==503 && url.endsWith("/v1/routes")) throw new Notice("Routing is offline. Keep your points or import GPX.");
            if(code==429) throw new Notice("Request limit reached. Try again later.");
            if(code==401||code==403) throw new Notice("Access denied. Check your sign-in or API key.");
            if(code<200||code>=300) throw new Notice("Service unavailable ("+code+"). Check your settings.");
            try(var in=c.getInputStream();var out=new ByteArrayOutputStream()) {
                byte[] buf=new byte[8192];
                for(int n;(n=in.read(buf))!=-1;) {
                    if(out.size()+n>5000000) throw new Notice("Response too large.");
                    out.write(buf,0,n);
                }
                return new String(out.toByteArray(),UTF_8);
            }
        } finally { c.disconnect(); }
    }
    private static JSONObject aero(String path,JSONObject body,String key) throws Exception {
        return new JSONObject(request(AERO+path,body==null?"DELETE":"POST","Authorization",
            key==null?null:"Bearer "+key,body));
    }
    private static JSONObject read(KeyVault vault) throws Exception {
        String value=vault.read();
        return value==null?new JSONObject():new JSONObject(value);
    }
    private JSObject execute(PluginCall call) throws Exception {
        String op=call.getString("action","");
        JSObject result = new JSObject();
        String email=call.getString("email","").trim();
        switch(op) {
            case "status": break;
            case "route": {
                if(BuildConfig.ROUTING_ORIGIN.isEmpty())throw new Notice("Online routing is not configured.");
                String key=read(account).optString("key");
                if(key.isEmpty())throw new Notice("Sign in to Aero for online routes.");
                JSONObject spec=new JSONObject(call.getString("spec",""));
                result.put("route",new JSONObject(request(BuildConfig.ROUTING_ORIGIN+"/v1/routes",
                    "POST","Authorization","Bearer "+key,spec)));
                break;
            }
            case "code":
                aero("codes",new JSONObject().put("email",email).put("for","account"),null);
                break;
            case "signup":
            case "signin": {
                if(account.read()!=null)throw new Notice("Sign out before changing accounts.");
                JSONObject details=new JSONObject().put("email",email).put("password",call.getString("password"))
                    .put("device",new JSONObject().put("name","AeroStride").put("platform","android"));
                if(op.equals("signup"))details.put("code",call.getString("code"));
                JSONObject signed=aero(op.equals("signup")?"accounts":"devices",details,null);
                account.write(new JSONObject().put("key",signed.getString("key")).put("email",email).toString());
                break;
            }
            case "signout": {
                String key=read(account).optString("key");
                account.clear();
                intervals.clear();
                coach.clear();
                try { if(!key.isEmpty())aero("devices/this",null,key); }
                catch(Exception e){result.put("notice","Signed out locally. Revoke this device in Aero when online.");}
                break;
            }
            case "disconnect": intervals.clear(); break;
            case "forgetCoach": coach.clear(); break;
            case "import": {
                LocalDate today=LocalDate.parse(call.getString("day",""));
                String mode=call.getString("source","");
                String key;
                if(mode.equals("aero") || (mode.equals("refresh") && read(intervals).optBoolean("shared"))) {
                    String session=read(account).optString("key");
                    if(session.isEmpty())throw new Notice("Sign in to Aero first.");
                    JSONObject reply=aero("logins/intervals",new JSONObject().put("since",0),session);
                    if(reply.isNull("login"))throw new Notice("No saved Intervals.icu connection. Use your personal key.");
                    key=reply.getString("login");
                    mode="aero";
                } else key=mode.equals("refresh")?read(intervals).optString("key"):call.getString("secret","").trim();
                if(!key.matches("[!-~]{1,200}"))throw new Notice("Check the Intervals.icu key.");
                String auth="Basic "+Base64.encodeToString(("API_KEY:"+key).getBytes(UTF_8),Base64.NO_WRAP);
                String path=ICU+"?oldest="+today.minusDays(28)+"&newest="+today;
                JSONArray all=new JSONArray(request(path,"GET","Authorization",auth,null)), runs=new JSONArray();
                for(int i=0;i<all.length();i++){
                    JSONObject row=all.optJSONObject(i);
                    if(row==null || !row.optString("type").matches("(Trail|Virtual|Treadmill)?Run")
                            || "STRAVA".equalsIgnoreCase(row.optString("source")))continue;
                    runs.put(new JSONObject(row,new String[]{"id","type","start_date_local","start_date",
                        "distance","icu_distance","moving_time","icu_rpe"}));
                }
                intervals.write(mode.equals("aero")?"{\"shared\":true}":new JSONObject().put("key",key).toString());
                result.put("runs",runs);
                break;
            }
            case "coach": case "saveCoach": {
                JSONObject settings=op.equals("coach")?read(coach):new JSONObject()
                    .put("provider",call.getString("provider")).put("key",call.getString("secret","").trim())
                    .put("model",call.getString("model","").trim());
                String provider=settings.optString("provider"), key=settings.optString("key"), model=settings.optString("model");
                if(!provider.matches("OpenAI|Gemini")|| !key.matches("[!-~]{5,512}") || !model.matches("[A-Za-z0-9._-]{1,80}"))
                    throw new Notice("Enter your provider key and model ID.");
                if(op.equals("saveCoach")) {coach.write(settings.toString());break;}
                String context=call.getString("context","");
                if(context.isEmpty()||context.length()>1200)throw new Notice("No options available.");
                String prompt="Choose the best of today's numbered, preselected running options given the runner's preference. "
                    +"Zero means rest. If no option fits, choose rest. Return only a single digit. "+context;
                String answer="";
                if(provider.equals("OpenAI")) {
                    JSONObject body=new JSONObject().put("model",model).put("input",prompt).put("store",false).put("max_output_tokens",512);
                    JSONArray items=new JSONObject(request("https://api.openai.com/v1/responses","POST","Authorization","Bearer "+key,body)).getJSONArray("output");
                    for(int i=0;i<items.length();i++){
                        JSONObject item=items.getJSONObject(i);
                        if("message".equals(item.optString("type"))) answer=item.getJSONArray("content").getJSONObject(0).getString("text");
                    }
                } else {
                    JSONObject body=new JSONObject().put("contents",new JSONArray().put(new JSONObject()
                        .put("parts",new JSONArray().put(new JSONObject().put("text",prompt)))));
                    JSONObject reply=new JSONObject(request("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",
                        "POST","x-goog-api-key",key,body));
                    answer=reply.getJSONArray("candidates").getJSONObject(0).getJSONObject("content")
                        .getJSONArray("parts").getJSONObject(0).getString("text");
                }
                if(!answer.trim().matches("[0-3]"))throw new Notice("No usable recommendation. Choose locally.");
                result.put("choice",Integer.parseInt(answer.trim()));
                break;
            }
            default: throw new Notice("Unknown request.");
        }
        result.put("routing",!BuildConfig.ROUTING_ORIGIN.isEmpty());
        result.put("maps",BuildConfig.MAPS_ENABLED);
        result.put("email",read(account).optString("email"));
        result.put("linked",intervals.read()!=null);
        result.put("provider",read(coach).optString("provider"));
        result.put("model",read(coach).optString("model"));
        return result;
    }

    @PluginMethod public void action(PluginCall call) {
        queue.execute(()->{
            try {call.resolve(execute(call));}
            catch(Notice e){call.reject(e.getMessage());}
            catch(Exception e){call.reject("Can’t complete this request. Check connectivity and settings.");}
        });
    }
}
