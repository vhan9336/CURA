package com.cura.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * The CURA phone app: a thin shell that opens the CURA web app on the server.
 * The server address is set once and can be changed from the menu.
 */
public final class MainActivity extends Activity {
  private static final int MIC_REQUEST = 41;
  private static final String PREFS = "cura";
  private static final String KEY_SERVER = "server";

  private WebView web;
  private ProgressBar progress;
  private LinearLayout setup;
  private LinearLayout offline;
  private EditText address;
  private TextView setupError;
  private PermissionRequest pendingMic;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);

    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(color("paper"));

    web = new WebView(this);
    web.setLayoutParams(
        new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    configure(web);
    root.addView(web);

    progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    progress.setMax(100);
    progress.setVisibility(View.GONE);
    FrameLayout.LayoutParams progressParams =
        new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3));
    progressParams.gravity = Gravity.TOP;
    root.addView(progress, progressParams);

    setup = buildSetup();
    root.addView(
        setup,
        new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    offline = buildOffline();
    root.addView(
        offline,
        new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    setContentView(root);

    String saved = prefs().getString(KEY_SERVER, "");
    if (saved == null || saved.isEmpty()) {
      showSetup(getString(R.string.default_server));
    } else {
      open(saved);
    }
  }

  // ----- web view ---------------------------------------------------------

  private void configure(WebView view) {
    WebSettings settings = view.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setSupportZoom(false);
    settings.setBuiltInZoomControls(false);
    settings.setUserAgentString(settings.getUserAgentString() + " CURAApp/1.0");
    view.setBackgroundColor(color("paper"));

    view.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView target, WebResourceRequest request) {
            return handleUrl(request.getUrl());
          }

          @Override
          public void onPageFinished(WebView target, String url) {
            progress.setVisibility(View.GONE);
          }

          @Override
          public void onReceivedError(
              WebView target, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
              progress.setVisibility(View.GONE);
              offline.setVisibility(View.VISIBLE);
            }
          }
        });

    view.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onProgressChanged(WebView target, int value) {
            progress.setProgress(value);
            progress.setVisibility(value >= 100 ? View.GONE : View.VISIBLE);
          }

          @Override
          public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> answerMic(request));
          }
        });
  }

  /** Keeps CURA inside the app and sends sms:, tel: and mailto: to other apps. */
  private boolean handleUrl(Uri uri) {
    String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
    if (scheme.equals("http") || scheme.equals("https")) {
      String host = uri.getHost() == null ? "" : uri.getHost();
      String current = web.getUrl() == null ? "" : Uri.parse(web.getUrl()).getHost();
      if (host.equals(current)) {
        return false;
      }
    }
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, uri));
    } catch (RuntimeException ignored) {
      // No app can open this link.
    }
    return true;
  }

  private void answerMic(PermissionRequest request) {
    boolean wantsAudio = false;
    for (String resource : request.getResources()) {
      if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
        wantsAudio = true;
      }
    }
    if (!wantsAudio) {
      request.deny();
      return;
    }
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
      request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
      return;
    }
    pendingMic = request;
    requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, MIC_REQUEST);
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(code, permissions, results);
    if (code != MIC_REQUEST || pendingMic == null) {
      return;
    }
    if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
      pendingMic.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
    } else {
      pendingMic.deny();
    }
    pendingMic = null;
  }

  // ----- screens ----------------------------------------------------------

  private LinearLayout buildSetup() {
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER_VERTICAL);
    box.setPadding(dp(24), dp(24), dp(24), dp(24));
    box.setBackgroundColor(color("paper"));
    box.setVisibility(View.GONE);

    TextView title = new TextView(this);
    title.setText(R.string.setup_title);
    title.setTextSize(26);
    title.setTextColor(color("ink"));
    box.addView(title);

    TextView body = new TextView(this);
    body.setText(R.string.setup_body);
    body.setTextSize(15);
    body.setTextColor(color("muted"));
    body.setPadding(0, dp(10), 0, dp(18));
    box.addView(body);

    address = new EditText(this);
    address.setSingleLine(true);
    address.setHint(R.string.setup_hint);
    address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
    box.addView(address);

    setupError = new TextView(this);
    setupError.setText(R.string.setup_error);
    setupError.setTextSize(14);
    setupError.setTextColor(color("rust"));
    setupError.setPadding(0, dp(8), 0, 0);
    setupError.setVisibility(View.GONE);
    box.addView(setupError);

    Button open = new Button(this);
    open.setText(R.string.setup_action);
    open.setOnClickListener(target -> submitSetup());
    LinearLayout.LayoutParams openParams =
        new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    openParams.topMargin = dp(18);
    box.addView(open, openParams);
    return box;
  }

  private LinearLayout buildOffline() {
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setPadding(dp(24), dp(24), dp(24), dp(24));
    box.setBackgroundColor(color("paper"));
    box.setVisibility(View.GONE);

    TextView title = new TextView(this);
    title.setText(R.string.offline_title);
    title.setTextSize(22);
    title.setTextColor(color("ink"));
    title.setGravity(Gravity.CENTER);
    box.addView(title);

    TextView body = new TextView(this);
    body.setText(R.string.offline_body);
    body.setTextSize(15);
    body.setTextColor(color("muted"));
    body.setGravity(Gravity.CENTER);
    body.setPadding(0, dp(10), 0, dp(18));
    box.addView(body);

    Button retry = new Button(this);
    retry.setText(R.string.retry);
    retry.setOnClickListener(
        target -> {
          offline.setVisibility(View.GONE);
          web.reload();
        });
    box.addView(retry);
    return box;
  }

  private void showSetup(String prefill) {
    offline.setVisibility(View.GONE);
    web.setVisibility(View.GONE);
    setup.setVisibility(View.VISIBLE);
    setupError.setVisibility(View.GONE);
    address.setText(prefill == null ? "" : prefill);
    address.setSelection(address.getText().length());
  }

  private void submitSetup() {
    String value = normalize(address.getText().toString());
    Uri parsed = value.isEmpty() ? null : Uri.parse(value);
    if (parsed == null || parsed.getHost() == null || parsed.getHost().isEmpty()) {
      setupError.setVisibility(View.VISIBLE);
      return;
    }
    setupError.setVisibility(View.GONE);
    prefs().edit().putString(KEY_SERVER, value).apply();
    open(value);
  }

  private void open(String base) {
    setup.setVisibility(View.GONE);
    offline.setVisibility(View.GONE);
    web.setVisibility(View.VISIBLE);
    web.loadUrl(base + "?app=1");
  }

  private static String normalize(String raw) {
    String text = raw == null ? "" : raw.trim();
    if (text.isEmpty()) {
      return "";
    }
    if (!text.startsWith("http://") && !text.startsWith("https://")) {
      text = "https://" + text;
    }
    if (!text.endsWith("/")) {
      text = text + "/";
    }
    return text;
  }

  // ----- menu and lifecycle -----------------------------------------------

  @Override
  public boolean onCreateOptionsMenu(Menu menu) {
    menu.add(0, 1, 0, R.string.menu_server);
    return true;
  }

  @Override
  public boolean onOptionsItemSelected(MenuItem item) {
    if (item.getItemId() == 1) {
      String saved = prefs().getString(KEY_SERVER, getString(R.string.default_server));
      showSetup(saved);
      return true;
    }
    return super.onOptionsItemSelected(item);
  }

  @Override
  public void onBackPressed() {
    if (setup.getVisibility() == View.VISIBLE) {
      super.onBackPressed();
      return;
    }
    if (web.canGoBack()) {
      web.goBack();
      return;
    }
    super.onBackPressed();
  }

  @Override
  protected void onDestroy() {
    if (web != null) {
      web.destroy();
    }
    super.onDestroy();
  }

  private SharedPreferences prefs() {
    return getSharedPreferences(PREFS, MODE_PRIVATE);
  }

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }

  private int color(String name) {
    return getResources().getColor(
        getResources().getIdentifier(name, "color", getPackageName()), getTheme());
  }
}
