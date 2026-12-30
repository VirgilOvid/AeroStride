package app.aero.stride;

import android.bluetooth.*;
import android.content.Context;
import android.os.Handler;
import java.util.UUID;
import java.util.function.Consumer;

/** Subscribe by user-selected address. All state changes run on the recorder worker. */
final class AndroidBelt extends BluetoothGattCallback implements AutoCloseable {
    private static UUID id(String shortId) {
        return UUID.fromString("0000"+shortId+"-0000-1000-8000-00805f9b34fb");
    }
    private final Context app;
    private final Handler worker;
    private final BluetoothDevice belt;
    private final Consumer<HeartRate> output;
    private BluetoothGatt active;
    private boolean closed;
    private int retry=2000;
    AndroidBelt(Context app, Handler worker, String address, Consumer<HeartRate> output) {
        this.app=app; this.worker=worker; this.output=output;
        var manager=app.getSystemService(BluetoothManager.class);
        belt=manager.getAdapter().getRemoteDevice(address);
        connect();
    }
    private void connect() {
        if(closed) return;
        try {
            active=belt.connectGatt(app,false,this,BluetoothDevice.TRANSPORT_LE);
            if(active==null) lost();
        } catch(SecurityException denied) {close();}
    }
    private void lost() {
        try {if(active!=null) active.close();} catch(SecurityException denied) {closed=true;}
        active=null;
        if(!closed) worker.postDelayed(this::connect,retry);
        retry=Math.min(30000,retry*2);
    }
    @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state) {
        worker.post(()->{
            if(g!=active || closed) return;
            try {
                if(status!=BluetoothGatt.GATT_SUCCESS || state==BluetoothProfile.STATE_DISCONNECTED) lost();
                else if(state==BluetoothProfile.STATE_CONNECTED && !g.discoverServices()) lost();
            } catch(SecurityException denied) {close();}
        });
    }
    @Override public void onServicesDiscovered(BluetoothGatt g,int status) {
        worker.post(()->{
            if(g!=active || closed) return;
            try {
                var service=g.getService(id("180d"));
                var ch=service==null?null:service.getCharacteristic(id("2a37"));
                var d=ch==null?null:ch.getDescriptor(id("2902"));
                if(status!=BluetoothGatt.GATT_SUCCESS || d==null || !g.setCharacteristicNotification(ch,true)
                    || !d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) || !g.writeDescriptor(d)) lost();
            } catch(SecurityException denied) {close();}
        });
    }
    @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status) {
        worker.post(()->{if(g==active && status!=BluetoothGatt.GATT_SUCCESS) lost();});
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c) {
        onCharacteristicChanged(g,c,c.getValue());
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] value) {
        if(!id("2a37").equals(c.getUuid())) return;
        var sample=HeartRate.parse(value);
        worker.post(()->{
            if(active==g && !closed && sample!=null) {retry=2000; output.accept(sample);}
        });
    }
    public void close() {
        closed=true;
        try {if(active!=null) active.close();} catch(SecurityException ignored) {}
        active=null;
    }
}
