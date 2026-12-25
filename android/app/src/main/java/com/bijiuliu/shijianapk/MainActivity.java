package com.bijiuliu.shijianapk;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.widget.FrameLayout;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.HapticFeedbackConstants;
import android.view.ViewParent;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebChromeClient;
import android.webkit.WebViewClient;
import android.window.OnBackInvokedCallback;

public final class MainActivity extends Activity {
    private static final String APP_URL = "file:///android_asset/www/index.html";
    private static final String APP_ROOT = "file:///android_asset/www/";
    private static final String THEME_BRIDGE = "AndroidTheme";
    private static final String HAPTIC_BRIDGE = "AndroidHaptics";

    private WebView webView;
    private OnBackInvokedCallback backInvokedCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createWebView(savedInstanceState);
        configureBackNavigation();
    }

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private void createWebView(Bundle savedInstanceState) {
        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        webView.setBackgroundColor(Color.TRANSPARENT);
        webView.setHapticFeedbackEnabled(true);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(false);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.setSafeBrowsingEnabled(true);
        }

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.removeJavascriptInterface("searchBoxJavaBridge_");
        webView.removeJavascriptInterface("accessibility");
        webView.removeJavascriptInterface("accessibilityTraversal");
        webView.addJavascriptInterface(new ThemeBridge(), THEME_BRIDGE);
        webView.addJavascriptInterface(new HapticBridge(), HAPTIC_BRIDGE);
        webView.addJavascriptInterface(new CopyBridge(), "AndroidCopy");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new LocalOnlyWebViewClient());
        // WebView padding does not resize its HTML viewport. Inset the parent instead.
        FrameLayout frame = new FrameLayout(this);
        frame.addView(webView);
        configureWindowInsets(frame);
        setContentView(frame);
        frame.requestApplyInsets();

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(APP_URL);
        }
    }

    @SuppressWarnings("deprecation")
    private void configureWindowInsets(FrameLayout view) {
        boolean systemDark = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        applySystemBarTheme(!systemDark);

        // Android 15 enforces edge-to-edge for targetSdk 35. Keep controls clear
        // of status/navigation bars while retaining compatibility with Android 6+.
        if (Build.VERSION.SDK_INT >= 35) {
            view.setOnApplyWindowInsetsListener((target, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                target.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
    }

    private boolean isLocalAppUri(Uri uri) {
        return uri != null && uri.toString().startsWith(APP_ROOT);
    }

    private void applySystemBarTheme(boolean light) {
        Window window = getWindow();
        int color = getColor(light ? R.color.app_background_light : R.color.app_background_dark);
        window.setStatusBarColor(color);
        window.setNavigationBarColor(light && Build.VERSION.SDK_INT < 26 ? Color.BLACK : color);
        window.getDecorView().setBackgroundColor(color);

        int flags = window.getDecorView().getSystemUiVisibility();
        flags = light
                ? flags | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                : flags & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags = light
                    ? flags | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                    : flags & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        window.getDecorView().setSystemUiVisibility(flags);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (webView != null) {
            webView.evaluateJavascript(
                    "window.dispatchEvent(new Event('shijian-system-theme-change'));",
                    null
            );
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) {
            webView.saveState(outState);
        }
        super.onSaveInstanceState(outState);
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void handleBackNavigation() {
        if (webView == null) {
            finishAfterTransition();
            return;
        }
        WebView current = webView;
        current.evaluateJavascript("typeof window.androidBack === 'function' && window.androidBack()", handled -> {
            if (current == webView && !"true".equals(handled) && !isFinishing()) {
                finishAfterTransition();
            }
        });
    }

    private void configureBackNavigation() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback = this::handleBackNavigation;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    backInvokedCallback
            );
        }
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && backInvokedCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            backInvokedCallback = null;
        }
        disposeWebView();
        super.onDestroy();
    }

    private void disposeWebView() {
        if (webView == null) {
            return;
        }
        WebView oldWebView = webView;
        webView = null;
        ViewParent parent = oldWebView.getParent();
        if (parent instanceof ViewGroup) {
            ((ViewGroup) parent).removeView(oldWebView);
        }
        oldWebView.stopLoading();
        oldWebView.removeJavascriptInterface("AndroidCopy");
        oldWebView.removeJavascriptInterface(THEME_BRIDGE);
        oldWebView.removeJavascriptInterface(HAPTIC_BRIDGE);
        oldWebView.setWebChromeClient(null);
        oldWebView.setWebViewClient(null);
        oldWebView.destroy();
    }

    private final class LocalOnlyWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !isLocalAppUri(request.getUrl());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return !isLocalAppUri(Uri.parse(url));
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != webView) {
                return false;
            }
            disposeWebView();
            createWebView(null);
            return true;
        }
    }

    private final class CopyBridge {
        @JavascriptInterface
        public boolean write(String text) {
            if (text == null || text.length() > 512) return false;
            try {
                ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                clipboard.setPrimaryClip(ClipData.newPlainText("时间计算器", text));
                return true;
            } catch (RuntimeException error) {
                return false;
            }
        }
    }

    private final class ThemeBridge {
        @JavascriptInterface
        public boolean isDark() {
            return (getResources().getConfiguration().uiMode
                    & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public void setLight(final boolean light) {
            runOnUiThread(() -> applySystemBarTheme(light));
        }
    }

    private final class HapticBridge {
        @JavascriptInterface
        public void tap() {
            runOnUiThread(() -> {
                if (webView != null) {
                    webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                }
            });
        }
    }
}
