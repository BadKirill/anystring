package com.badkirill.anystring;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AudioSessionPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
