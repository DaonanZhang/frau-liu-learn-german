from django.test import SimpleTestCase

from apps.accounts.serializers.registration import RegisterSerializer


class RegisterPhoneLengthTests(SimpleTestCase):
    def serializer(self, *, country_code: str, telephone: str) -> RegisterSerializer:
        return RegisterSerializer(
            data={
                "country_code": country_code,
                "telephone": telephone,
                "email": "learner@example.com",
                "password": "secret1",
            }
        )

    def test_brazil_accepts_mobile_number_with_or_without_domestic_prefix(self) -> None:
        for telephone in ("11912345678", "011912345678"):
            with self.subTest(telephone=telephone):
                serializer = self.serializer(country_code="+55", telephone=telephone)
                self.assertTrue(serializer.is_valid(), serializer.errors)

    def test_germany_accepts_supported_length_range(self) -> None:
        for telephone in ("1512345678", "015123456789"):
            with self.subTest(telephone=telephone):
                serializer = self.serializer(country_code="+49", telephone=telephone)
                self.assertTrue(serializer.is_valid(), serializer.errors)

    def test_rejects_number_outside_country_length_range(self) -> None:
        serializer = self.serializer(country_code="+55", telephone="123456789")

        self.assertFalse(serializer.is_valid())
        self.assertEqual(
            serializer.errors["telephone"][0],
            "巴西手机号必须为10至12位数字。",
        )
