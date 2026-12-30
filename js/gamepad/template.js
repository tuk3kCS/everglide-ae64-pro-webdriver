/* Shared controller workspace for Reloaded and Legacy. */
window.AE64GamepadTemplate = `
<div class="gp-toolbar">
  <div class="gp-tabs" role="group" aria-label="⟦panels.GamepadViews⟧">
    <button class="button ghost" type="button" data-gamepad-view="setup" data-keyboard-input="allow" aria-controls="gamepadSetup">⟦gp.mapping⟧</button>
    <button class="button ghost" type="button" data-gamepad-view="configuration" data-keyboard-input="allow" aria-controls="gamepadTuning">⟦template.AnalogTuning⟧</button>
    <button class="button ghost" type="button" data-gamepad-view="tester" data-keyboard-input="allow" aria-controls="gamepadTester">⟦panels.Tester⟧</button>
  </div>
  <div class="gp-device-summary">
    <div id="compatibility" class="compatibility" role="status" aria-atomic="true">
      <span class="compat-icon" aria-hidden="true"></span>
      <div>
        <strong>⟦studio.KeyboardDisconnected⟧</strong>
        <p hidden></p>
      </div>
    </div>
    <p id="deviceStatus" class="sr-only" role="status" hidden></p>
    <button id="connect" type="button" data-keyboard-input="allow" hidden>⟦connectKeyboard⟧</button>
  </div>
</div>
<div class="gp-demo-note" id="gamepadDemo" hidden>
  <p>⟦gp.demoHint⟧</p>
  <button type="button" class="button ghost small" id="resetGamepadDemo" data-keyboard-input="allow">⟦gp.resetDemo⟧</button>
</div>
<div class="panel gp-settings">
  <div class="gp-options">
    <label class="usb-device-label" for="usbDeviceEnabled">
      <strong id="usbDeviceTitle">⟦template.XboxControllerDevice⟧</strong>
      <input data-keyboard-input="allow" id="usbDeviceEnabled" class="toggle" type="checkbox" role="switch" aria-describedby="usbDeviceStatus usbDeviceHint" disabled>
    </label>
    <label>
      <span>⟦template.OutputMode⟧</span>
      <select data-keyboard-input="allow" id="outputMode">
        <option value="controller">⟦gamepad-overview.ControllerAssignmentsOnly⟧</option>
        <option value="mixed">⟦gamepad-overview.KeyboardController⟧</option>
        <option value="off">⟦gamepad-overview.GamepadOff2⟧</option>
      </select>
    </label>
    <button type="button" class="button ghost small gp-expand" id="gpExpand" data-keyboard-input="allow" aria-expanded="false" aria-controls="gpMore">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>
      ⟦template.ProfileSettings⟧
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
    </button>
  </div>
  <p id="usbDeviceStatus" role="status" hidden></p>
  <p id="usbDeviceHint" hidden></p>
  <div id="gpMore" hidden>
    <div class="profilebar">
      <label class="profile-name">
        <span>⟦profileName⟧</span>
        <input data-keyboard-input="allow" id="profileName" maxlength="64" value="Analog essentials" aria-label="⟦profileName⟧">
      </label>
      <label>
        <span>⟦template.ControllerType⟧</span>
        <select data-keyboard-input="allow" id="transportMode">
          <option value="xinput">⟦firmware-page.XboxXinput⟧</option>
          <option value="hid">⟦protocol.UsbHidGamepad⟧</option>
        </select>
      </label>
      <div class="profile-actions">
        <button id="apply" class="button primary" disabled>⟦template.ApplyToKeyboard⟧ <span>↗</span></button>
      </div>
    </div>
    <details class="reloaded-gamepad-diagnostics">
      <summary data-keyboard-input="allow">⟦template.ControllerTools⟧</summary>
      <div class="controller-tools-body">
        <div id="controllerReportSettings" class="hidden" hidden>
          <label for="controllerReportRate">⟦template.SessionReportRate⟧</label>
          <div class="controller-rate-actions">
            <select id="controllerReportRate" data-keyboard-input="allow">
              <option value="" disabled selected>⟦template.SelectARate⟧</option>
              <option value="250">⟦template.Hz⟧</option>
              <option value="500">⟦template.Hz2⟧</option>
              <option value="1000">⟦template.Hz3⟧</option>
            </select>
            <button id="setControllerReportRate" class="button ghost small" type="button" data-keyboard-input="allow" disabled>⟦template.SetRate⟧</button>
          </div>
        </div>
        <div class="controller-diagnostic-read">
          <button id="readControllerDiagnostics" type="button" class="button ghost small" data-keyboard-input="allow" hidden>⟦template.ReadDiagnostics⟧</button>
          <div id="controllerDiagnosticsStatus" role="status" hidden></div>
        </div>
      </div>
    </details>
  </div>
</div>
<p id="travelSyncStatus" class="sr-only" role="status"></p>
<div class="gp-board layout-board">
  <div class="keyboard-wrap" tabindex="0" role="region" aria-label="⟦panels.PhysicalKeyboard⟧" data-keyboard-input="allow">
    <div id="keyboard" class="keyboard" aria-label="⟦template.PhysicalAe64ProKeyboard⟧"></div>
  </div>
</div>
<div class="panel assignment-head">
  <kbd id="selectedKeyName"></kbd>
  <div class="gp-selection" aria-live="polite">
    <strong id="selectedAction"></strong>
    <small id="selectedHint"></small>
  </div>
  <span id="mappedCount" class="badge"></span>
  <button id="clearBinding" class="button ghost small" type="button" data-keyboard-input="allow">⟦template.RemoveAssignment⟧</button>
</div>
<p id="editorError" class="inline-error" role="alert"></p>
<section id="gamepadSetup" aria-label="⟦template.ControllerMapping⟧">
  <div id="controlPicker" class="control-picker" aria-label="⟦template.ControllerAction⟧"></div>
  <p class="gp-hint">⟦gp.drag⟧</p>
</section>
<div id="gamepadTuning" hidden>
  <section class="panel tuning-card">
    <div class="card-head">
      <div>
        <h2>⟦template.AnalogTuning⟧</h2>
        <p id="tuningLead">⟦studio.SelectAnAssignedKeyOrChooseAController⟧</p>
      </div>
      <span id="tuningControl" class="badge">—</span>
    </div>
    <div id="analogEditor" hidden>
      <p id="deviceTravel" role="status"></p>
      <div class="range-inputs">
        <label>
          <span>⟦template.Start⟧</span>
          <div class="unit-input">
            <input data-keyboard-input="allow" id="startMm" type="number" min="0" max="4" step="0.001" value="0.500">
            <b>mm</b>
          </div>
          <small>⟦template.StartOfTheCurveSTravelWindow⟧</small>
        </label>
        <label>
          <span>⟦template.End⟧</span>
          <div class="unit-input">
            <input data-keyboard-input="allow" id="endMm" type="number" min="0.001" max="4" step="0.001" value="3.500">
            <b>mm</b>
          </div>
          <small>⟦template.EndOfTheCurveSTravelWindow⟧</small>
        </label>
        <label>
          <span>⟦template.SwitchTravel⟧</span>
          <div class="unit-input">
            <input data-keyboard-input="allow" id="maxTravelMm" type="number" min="0.01" max="10" step="0.001" value="4.000">
            <b>mm</b>
          </div>
          <small>⟦template.MatchYourSwitch⟧</small>
        </label>
      </div>
      <div class="curve-section">
        <div class="curve-header"><h3>⟦template.AnalogCurve⟧</h3><span id="curveDescription"></span></div>
        <figure class="curve-figure">
          <svg id="curveGraph" viewBox="0 0 336 176" role="group" aria-label="⟦template.KeyTravelInMillimetersVersusControllerOutputFrom⟧">
            <defs>
              <linearGradient id="curveShade" x2="0%" y2="100%">
                <stop offset="0" stop-opacity=".28"/>
                <stop offset="1" stop-opacity=".04"/>
              </linearGradient>
            </defs>
            <path d="M33 15H312V145H33Z M33 47.5H312 M33 80H312 M33 112.5H312 M102.75 15V145 M172.5 15V145 M242.25 15V145" class="chart-grid"/>
            <path id="curveArea" fill="url(#curveShade)"/>
            <polyline id="curveLine"/>
            <circle data-keyboard-input="allow" data-curve-point="0" tabindex="0" role="button" r="5"><title></title></circle>
            <circle data-keyboard-input="allow" data-curve-point="1" tabindex="0" role="button" r="5"><title></title></circle>
            <circle data-keyboard-input="allow" data-curve-point="2" tabindex="0" role="button" r="5"><title></title></circle>
            <circle data-keyboard-input="allow" data-curve-point="3" tabindex="0" role="button" r="5"><title></title></circle>
            <text x="25" y="18" text-anchor="end">255</text>
            <text x="25" y="83" text-anchor="end">128</text>
            <text x="25" y="148" text-anchor="end">0</text>
            <text id="curveMin" x="33" y="159"></text>
            <text id="curveMax" x="312" y="159" text-anchor="end"></text>
            <text x="172.5" y="172" text-anchor="middle">⟦template.KeyTravel⟧</text>
          </svg>
        </figure>
        <div class="curve-point-fields">
          <label>⟦template.Point⟧<select id="curvePoint" data-keyboard-input="allow"><option value="0">1</option><option value="1">2</option><option value="2">3</option><option value="3">4</option></select></label>
          <label>⟦template.TravelMm⟧<input id="curvePointTravel" type="number" inputmode="decimal" min="0" max="10" step="0.001" title="⟦template.SnapsToTheNearestSupportedPosition⟧" data-keyboard-input="allow"></label>
          <label>⟦template.Output⟧<input id="curvePointOutput" type="number" inputmode="numeric" min="0" max="255" step="1" data-keyboard-input="allow"></label>
        </div>
        <div class="curve-preset-header">⟦template.CurvePresets⟧</div>
        <div class="curve-presets" id="curveSelector" role="group" aria-label="⟦template.CurvePresets⟧"></div>
      </div>
    </div>
    <div id="digitalEditor" class="digital-inheritance" hidden>
      <span>◎</span>
      <div>
        <h3>⟦template.DigitalButtonTiming⟧</h3>
        <p>⟦template.DigitalControllerButtonsFollowThisKeySNormal⟧</p>
        <a href="#performance" data-keyboard-input="allow" data-gamepad-performance>⟦template.OpenKeyboardSettings⟧</a>
      </div>
    </div>

  </section>
  <section class="panel behavior-card">
    <div class="card-head">
      <div>
        <h2>⟦template.StickResponse⟧</h2>
        <p>⟦template.ChooseHowOpposingDirectionsAndDiagonalsBehave⟧</p>
      </div>
    </div>
    <div id="stickSettings" class="stick-settings"></div>
  </section>
</div>
<section class="panel" id="gamepadTester" hidden>
  <h2>⟦panels.ControllerTester⟧</h2>
  <p role="status">⟦panels.PressAButtonOnYourControllerToBegin⟧</p>
  <div class="tester-signals"></div>
</section>
`;
