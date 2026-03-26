import streamlit as st
import serial
import plotly.graph_objects as go
from datetime import datetime
import time
import random

# ==== CHANGE IF NEEDED ====
try:
    if "ser" not in st.session_state:
        st.session_state.ser = serial.Serial('/dev/tty.usbserial-2140', 9600, timeout=1)
    ser = st.session_state.ser
except Exception as e:
    ser = None

st.set_page_config(page_title="Water Quality Monitor", layout="wide")

# ---- FULL PAGE BORDER & STYLE ----
st.markdown("""
<style>
html, body, [class*="css"]  {
    background-color: #0e1f2f;
}

.block-container {
    border: 4px solid #4fd1ff;
    border-radius: 20px;
    padding: 30px;
    box-shadow: 0 0 40px rgba(79,209,255,0.4);
}

.title {
    font-size:42px;
    font-weight:bold;
    color:#4fd1ff;
    text-align:center;
}

.status {
    font-size:26px;
    font-weight:bold;
    text-align:center;
}

.footer {
    font-size:14px;
    color:#9aa5b1;
    text-align:center;
}
</style>
""", unsafe_allow_html=True)

st.markdown('<div class="title">🌊 Real-Time Water Quality Monitoring System</div>', unsafe_allow_html=True)
st.markdown("---")

# Layout
col1, col2, col3 = st.columns(3)

clarity_placeholder = col1.empty()
temp_placeholder = col2.empty()
wqi_placeholder = col3.empty()

status_placeholder = st.empty()
chart_placeholder = st.empty()
footer_placeholder = st.empty()

# ---- Preserve Graph Data ----
if "clarity_data" not in st.session_state:
    st.session_state.clarity_data = []
if "time_data" not in st.session_state:
    st.session_state.time_data = []
if "seconds" not in st.session_state:
    st.session_state.seconds = 0

st.session_state.seconds += 1

clarity, temp = None, None

if ser is not None:
    try:
        if ser.in_waiting > 0:
            line = ser.readline().decode('utf-8').strip()
            parts = line.split(",")
            clarity = float(parts[0].split(":")[1])
            temp = float(parts[1].split(":")[1])
    except Exception as e:
        pass

# Simulation if no data found
if clarity is None or temp is None:
    clarity = random.randint(60, 95)
    temp = random.uniform(20.0, 30.0)

# ----- WQI Calculation -----
wqi = (clarity * 0.7) + ((50 - abs(temp - 25)) * 0.3)
wqi = max(0, min(100, wqi))

# ----- Clarity Gauge -----
fig_clarity = go.Figure(go.Indicator(
    mode="gauge+number",
    value=clarity,
    title={'text': "Water Clarity (%)", 'font': {'color': 'white'}},
    number={'font': {'color': 'white'}},
    gauge={
        'axis': {'range': [0,100], 'tickcolor': "white"},
        'bar': {'color': "#00c3ff"},
        'steps': [
            {'range': [0,40], 'color': "#ff4b4b"},
            {'range': [40,80], 'color': "#ffa500"},
            {'range': [80,100], 'color': "#00ff88"}
        ]
    }
))
fig_clarity.update_layout(paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", margin=dict(t=50, b=20, l=20, r=20))
clarity_placeholder.plotly_chart(fig_clarity, use_container_width=True)

# ----- Temperature Gauge -----
fig_temp = go.Figure(go.Indicator(
    mode="gauge+number",
    value=temp,
    title={'text': "Temperature (°C)", 'font': {'color': 'white'}},
    number={'font': {'color': 'white'}},
    gauge={
        'axis': {'range': [0,50], 'tickcolor': "white"},
        'bar': {'color': "#4fd1ff"},
    }
))
fig_temp.update_layout(paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", margin=dict(t=50, b=20, l=20, r=20))
temp_placeholder.plotly_chart(fig_temp, use_container_width=True)

# ----- WQI Gauge -----
fig_wqi = go.Figure(go.Indicator(
    mode="gauge+number",
    value=wqi,
    title={'text': "Water Quality Index", 'font': {'color': 'white'}},
    number={'font': {'color': 'white'}},
    gauge={
        'axis': {'range': [0,100], 'tickcolor': "white"},
        'bar': {'color': "#6a5acd"},
        'steps': [
            {'range': [0,40], 'color': "#ff4b4b"},
            {'range': [40,70], 'color': "#ffa500"},
            {'range': [70,100], 'color': "#00ff88"}
        ]
    }
))
fig_wqi.update_layout(paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", margin=dict(t=50, b=20, l=20, r=20))
wqi_placeholder.plotly_chart(fig_wqi, use_container_width=True)

# ----- Status -----
if wqi > 70:
    status = "🟢 GOOD QUALITY WATER"
elif wqi > 40:
    status = "🟡 MODERATE QUALITY"
else:
    status = "🔴 POOR QUALITY"

status_placeholder.markdown(
    f'<div class="status">Status: {status}</div>',
    unsafe_allow_html=True
)

# ----- WATER CLARITY vs TIME -----
st.session_state.clarity_data.append(clarity)
st.session_state.time_data.append(st.session_state.seconds)

if len(st.session_state.clarity_data) > 20:
    st.session_state.clarity_data.pop(0)
    st.session_state.time_data.pop(0)

fig = go.Figure()

fig.add_trace(go.Scatter(
    x=st.session_state.time_data,
    y=st.session_state.clarity_data,
    mode='lines+markers',
    line=dict(color='#00ffff', width=4),
    marker=dict(size=8)
))

fig.update_layout(
    template="plotly_dark",
    height=420,
    title="Water Clarity vs Time (Seconds)",
    xaxis_title="Time (seconds)",
    yaxis_title="Water Clarity (%)",
    xaxis=dict(dtick=1),
    yaxis=dict(range=[0,100]),
    paper_bgcolor="rgba(0,0,0,0)",
    plot_bgcolor="rgba(0,0,0,0)",
)

chart_placeholder.plotly_chart(fig, use_container_width=True)

# ---- Footer ----
arduino_status = "✅ Connected" if ser is not None else "❌ Not Connected (Using Simulation)"
footer_placeholder.markdown(
    f'<div class="footer">Last Update: {datetime.now().strftime("%H:%M:%S")} | Arduino Status: {arduino_status}</div>',
    unsafe_allow_html=True
)

time.sleep(1)
st.rerun()
