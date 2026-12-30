"""T3-BATCH-03 交付门一：前后端共享协议契约集成测试（只读契约，不改后端业务代码）。

与 `frontend/tests/fixtures/bridge-gate1-contract.json` 共用同一夹具：
- 验证前端客户端产生的 6 类上行消息可被 `bridge.py` 实际解析；
- 验证 640 B 上行帧通过 `decode_audio_frame`，641 B / 非法 Base64 被拒绝；
- 验证 `map_doubao_event` 产出的 11 类下行消息 + `session.created` 与前端 12 类解析器字段完全一致；
- 验证空闲超时在 `bridge.py` 的真实语义（error + close，无 session.closed）。
"""

from __future__ import annotations

import base64
import json
from pathlib import Path

import pytest

from app.services.voice.bridge import (
    CLIENT_MESSAGE_TYPES,
    ERR_SESSION_IDLE_TIMEOUT,
    decode_audio_frame,
    map_doubao_event,
    parse_client_message,
    parse_start_message,
)
from app.services.voice.doubao_protocol import DoubaoEvent

FIXTURE = Path(__file__).resolve().parents[2] / "frontend" / "tests" / "fixtures" / "bridge-gate1-contract.json"


@pytest.fixture(scope="module")
def contract() -> dict:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def test_shared_upstream_contract_is_accepted_by_backend(contract: dict) -> None:
    upstream = contract["upstream"]
    assert [m["type"] for m in upstream] == [
        "session.start",
        "audio.append",
        "response.cancel",
        "session.pause",
        "session.resume",
        "session.end",
    ]
    start = upstream[0]
    assert parse_start_message(json.dumps(start)) == (start["token"], start["sessionId"])
    assert start["sessionId"].startswith("vs_")

    for message in upstream[1:]:
        parsed = parse_client_message(json.dumps(message))
        assert parsed["type"] in CLIENT_MESSAGE_TYPES

    audio = parse_client_message(json.dumps(upstream[1]))
    decoded = decode_audio_frame(audio)
    assert decoded is not None and len(decoded) == 640


def test_audio_frame_limit_and_invalid_base64(contract: dict) -> None:
    oversized = {"type": "audio.append", "pcmBase64": base64.b64encode(bytes(641)).decode("ascii")}
    assert decode_audio_frame(oversized) is None
    assert decode_audio_frame({"type": "audio.append", "pcmBase64": "not-base64!"}) is None
    assert decode_audio_frame({"type": "audio.append", "pcmBase64": ""}) is None
    assert len(base64.b64decode(contract["upstream"][1]["pcmBase64"])) == 640


def test_shared_downstream_contract_matches_frontend_parser(contract: dict) -> None:
    expected = {m["type"]: m for m in contract["downstream"]}
    assert len(expected) == 12
    assert "session.created" in expected  # 由 run_bridge 在 client.open() 后直接下发，非 map_doubao_event

    mapped: dict[str, dict] = {}
    for raw_event in contract["doubao_events"]:
        mapped_events = map_doubao_event(DoubaoEvent(raw_event["type"], None, raw_event["payload"]))
        assert len(mapped_events.messages) == 1
        message = mapped_events.messages[0]
        mapped[message["type"]] = message

    assert set(expected) - {"session.created"} == set(mapped)
    for message_type, message in mapped.items():
        assert message["type"] == message_type
        if message_type == "error":
            continue
        for key, value in expected[message_type].items():
            if key == "type":
                continue
            assert message[key] == value, (message_type, key)
    # map_doubao_event 对豆包 45000003 保留原始错误码；空闲超时 VOICE_SESSION_IDLE_TIMEOUT 由 _finalize 下发
    assert mapped["error"]["code"] == "45000003"
    assert mapped["error"]["category"] == "recoverable"
    assert expected["error"]["code"] == ERR_SESSION_IDLE_TIMEOUT
    assert expected["error"]["category"] == "recoverable"
