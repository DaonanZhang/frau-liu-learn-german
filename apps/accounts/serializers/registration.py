from __future__ import annotations

from rest_framework import serializers

COUNTRY_PHONE_RULES = (
    ("+86", "CN", "中国", 11, 11),
    ("+49", "DE", "德国", 10, 12),
    ("+43", "AT", "奥地利", 7, 14),
    ("+41", "CH", "瑞士", 9, 10),
    ("+852", "CN-HK", "中国香港", 8, 8),
    ("+853", "CN-MO", "中国澳门", 8, 8),
    ("+886", "CN-TW", "中国台湾", 9, 10),
    ("+65", "SG", "新加坡", 8, 8),
    ("+81", "JP", "日本", 10, 11),
    ("+82", "KR", "韩国", 9, 11),
    ("+44", "GB", "英国", 10, 11),
    ("+33", "FR", "法国", 9, 10),
    ("+1", "US", "美国", 10, 11),
    ("+55", "BR", "巴西", 10, 12),
    ("+61", "AU", "澳大利亚", 9, 10),
)
COUNTRY_CODE_CHOICES = tuple((code, region) for code, region, _, _, _ in COUNTRY_PHONE_RULES)
PHONE_LENGTH_RULES = {
    code: (country_name, min_length, max_length)
    for code, _, country_name, min_length, max_length in COUNTRY_PHONE_RULES
}

# =========================
# Step 1: verify code
# =========================

class RegisterVerifyCodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)


# =========================
# Step 2: register
# =========================

class RegisterSerializer(serializers.Serializer):
    telephone = serializers.CharField(max_length=15)
    country_code = serializers.ChoiceField(
        choices=COUNTRY_CODE_CHOICES,
        error_messages={
            "invalid_choice": "请选择有效的国家区号。",
            "required": "国家区号不能为空。",
        },
    )
    email = serializers.EmailField(
        error_messages={
            "required": "邮箱不能为空。",
            "blank": "邮箱不能为空。",
            "invalid": "请输入有效的邮箱地址。",
        },
    )
    password = serializers.CharField(
        min_length=6,
        write_only=True,
        error_messages={
            "required": "密码不能为空。",
            "blank": "密码不能为空。",
            "min_length": "密码至少需要6位。",
        },
    )

    def validate_telephone(self, value: str) -> str:
        return "".join(ch for ch in str(value or "").strip() if ch.isdigit())

    def validate(self, attrs):
        country_name, min_length, max_length = PHONE_LENGTH_RULES[attrs["country_code"]]
        telephone = attrs["telephone"]
        if not min_length <= len(telephone) <= max_length:
            length_text = (
                f"{min_length}位" if min_length == max_length else f"{min_length}至{max_length}位"
            )
            raise serializers.ValidationError(
                {"telephone": f"{country_name}手机号必须为{length_text}数字。"}
            )
        return attrs

    def validate_email(self, value: str) -> str:
        normalized = str(value or "").strip().lower()
        if not normalized:
            raise serializers.ValidationError("邮箱不能为空。")
        return normalized
