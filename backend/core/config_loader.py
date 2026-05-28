"""
YAML 配置加载器

从 /data/config.yaml 读取所有后端配置，
供 settings.py 及各业务模块统一使用。
"""

import os
from pathlib import Path
from typing import Any, Dict, List

import yaml


# 配置文件路径（优先从环境变量读取，默认指向项目根目录下的 data/）
_env_path = os.environ.get("STARLIGHT_CONFIG_PATH", "")
CONFIG_PATH = Path(_env_path) if _env_path else (
    Path(__file__).resolve().parent.parent / "data" / "config.yaml"
)


class Config:
    """配置容器，支持点号访问，如 config.django.secret_key"""

    def __init__(self, data: Dict[str, Any]):
        self._data = data

    def __getattr__(self, name: str) -> Any:
        value = self._data.get(name)
        if isinstance(value, dict):
            return Config(value)
        if isinstance(value, list):
            return [Config(item) if isinstance(item, dict) else item for item in value]
        return value

    def get(self, name: str, default: Any = None) -> Any:
        return self._data.get(name, default)

    def to_dict(self) -> Dict[str, Any]:
        return self._data


def load_yaml_config(path: Path = CONFIG_PATH) -> Config:
    """加载 YAML 配置文件并返回 Config 对象"""
    if not path.exists():
        raise FileNotFoundError(f"Configuration file not found: {path}")

    with open(path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f)

    if not isinstance(data, dict):
        raise ValueError("YAML configuration must be a top-level mapping.")

    return Config(data)


# 全局单例配置对象
config = load_yaml_config()
