import csv
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.lexicon.models import DictionaryEntry, DictionaryForm
from apps.lexicon.models.dictionary import normalize_dictionary_form


CORPUS_TERMS = Path(__file__).resolve().parents[2] / "data" / "curated_corpus_terms.tsv"


ENTRIES = (
    ("am", "preposition", "an dem 的缩合；在……（时间或地点）；am + 最高级表示“最……”"),
    ("ans", "preposition", "an das 的缩合；到……旁边，朝……"),
    ("aufs", "preposition", "auf das 的缩合；到……上面，去……"),
    ("beim", "preposition", "bei dem 的缩合；在……那里；做……时"),
    ("durchs", "preposition", "durch das 的缩合；穿过……，经过……"),
    ("fürs", "preposition", "für das 的缩合；为了……，给……"),
    ("im", "preposition", "in dem 的缩合；在……里；在……期间"),
    ("ins", "preposition", "in das 的缩合；进入……，到……里"),
    ("übers", "preposition", "über das 的缩合；越过……；关于……"),
    ("ums", "preposition", "um das 的缩合；围绕……；涉及……"),
    ("zum", "preposition", "zu dem 的缩合；到……去；用于……；做……时"),
    ("zur", "preposition", "zu der 的缩合；到……去；用于……"),
    ("bzw.", "abbreviation", "beziehungsweise 的缩写；或；分别；更确切地说"),
    ("ca.", "abbreviation", "circa 的缩写；大约"),
    ("etw.", "abbreviation", "etwas 的缩写；某物，某事；一点"),
    ("usw.", "abbreviation", "und so weiter 的缩写；等等"),
    ("daran", "adverb", "在这上面；对此；与此有关，具体译法取决于搭配"),
    ("hin", "adverb", "向那里，朝那个方向；也用于可分动词和方向搭配"),
    ("indem", "conjunction", "通过……的方式，以……的办法"),
    ("insbesondere", "adverb", "尤其，特别是"),
    ("keineswegs", "adverb", "绝不，丝毫不"),
    ("mittlerweile", "adverb", "其间，与此同时；到如今"),
    ("ohnehin", "adverb", "反正，无论如何；本来就"),
    ("sodass", "conjunction", "以致，因此导致……"),
    ("sowohl", "conjunction", "与 als auch 搭配，表示“既……又……”"),
    ("sowie", "conjunction", "以及；一……就……"),
    ("stattdessen", "adverb", "取而代之，改为……"),
    ("vielmehr", "adverb", "更确切地说；反而，而是"),
    ("weder", "conjunction", "与 noch 搭配，表示“既不……也不……”"),
)

# Headword, whole-word Chinese gloss, and inflected forms seen in the corpus.
COMPOUND_NOUNS = (
    ("Anschlussfrage", "追问；接续提问", ("Anschlussfragen",)),
    ("Arbeitsplatz", "工作岗位；工作场所", ("Arbeitsplätze", "Arbeitsplätzen")),
    ("Aufenthaltsland", "居留国；所在国", ()),
    ("Aufstiegsmöglichkeit", "晋升机会；向上发展的机会", ("Aufstiegsmöglichkeiten",)),
    ("Außengelände", "户外场地；室外区域", ()),
    ("Belohnungszentrum", "奖励中枢", ("Belohnungszentren",)),
    ("Bildungsangebot", "教育项目；可选的教育服务", ("Bildungsangebote",)),
    ("Biosiegel", "有机认证标志", ("Biosiegeln",)),
    ("Blickwinkel", "视角；看问题的角度", ("Blickwinkeln",)),
    ("Dieselskandal", "柴油车排放丑闻", ()),
    ("Einsatzstelle", "工作派驻点；志愿服务岗位或接收单位", ()),
    ("Fehltag", "缺勤日；缺课日", ("Fehltage",)),
    ("Frühförderung", "儿童早期干预；早期发展支持", ()),
    ("Ganztagsschule", "全天制学校（下午也安排课程或照管）", ("Ganztagsschulen",)),
    ("Gartenbauwissenschaftler", "园艺学研究人员", ()),
    ("Gehirnforscher", "脑科学研究人员", ()),
    ("Geschwindigkeitsunfall", "因车速不当引发的交通事故", ("Geschwindigkeitsunfälle",)),
    ("Gesprächspartnerin", "交谈对象（女性）；对话伙伴（女性）", ()),
    ("Gestaltungsfreiheit", "设计自由；自主安排的空间", ()),
    ("Großstadtjugendliche", "大城市的青少年", ("Großstadtjugendlichen",)),
    ("Heizungsnotdienst", "供暖设备紧急维修服务", ()),
    ("Informationsexplosion", "信息爆炸", ()),
    ("Kindergartenbereich", "幼儿园区域；学前教育领域", ()),
    ("Kinderbetreuerin", "儿童照护人员（女性）", ("Kinderbetreuerinnen",)),
    ("Klassengruppe", "班级小组；由同班学生组成的群组", ()),
    ("Kleidungsstück", "一件衣服；服装单品", ("Kleidungsstücke", "Kleidungsstücken")),
    ("Klimabilanz", "气候影响核算；常指温室气体排放收支", ()),
    ("Lebensmittelspende", "食品捐赠；捐赠的食品", ("Lebensmittelspenden",)),
    ("Liegewiese", "供人躺卧休息的草坪", ("Liegewiesen",)),
    ("Mannschaftskollege", "同队队员；队友", ("Mannschaftskollegen",)),
    ("Mobilfunkgeneration", "移动通信技术的代次（如 4G、5G）", ("Mobilfunkgenerationen",)),
    ("Nichtakademikerfamilie", "父母没有大学学历的家庭", ("Nichtakademikerfamilien",)),
    ("Online-Händler", "网络零售商；网店商家", ("Online-Händlern",)),
    ("Projektarbeit", "项目工作；以完成项目为形式的学习活动", ("Projektarbeiten",)),
    ("Renteneintritt", "退休；开始领取养老金", ()),
    ("Rückkehrrecht", "返回的权利；回到原岗位或原状态的权利", ()),
    ("Rückzugsraum", "可独处休息的空间；隐蔽处", ("Rückzugsräume",)),
    ("Rundwanderung", "环线徒步；走一圈回到起点的徒步", ("Rundwanderungen",)),
    ("Schlüsselfunktion", "关键作用；核心职能", ("Schlüsselfunktionen",)),
    ("Spieldauer", "比赛时长；游戏或演出的持续时间", ()),
    ("Stadtbücherei", "市立图书馆", ("Stadtbüchereien",)),
    ("Stundenplanerstellung", "课表编排；制作课程表", ()),
    ("Transportweg", "运输路线；运输通道", ("Transportwege", "Transportwegen")),
    ("Tulpenhändler", "郁金香商人", ("Tulpenhändlern",)),
    ("Übernachtungsmöglichkeit", "住宿选择；可住宿的地方", ("Übernachtungsmöglichkeiten",)),
    ("Umweltingenieur", "环境工程师", ("Umweltingenieure", "Umweltingenieuren")),
    ("Verkehrsverbindung", "交通线路；交通接驳", ("Verkehrsverbindungen",)),
    ("Wasserleitung", "供水管；输水管道", ("Wasserleitungen",)),
    ("Wissenschaftsakademie", "科学院；学术研究院", ("Wissenschaftsakademien",)),
    ("Wissenschaftskommunikation", "科学传播；面向公众的科学交流", ()),
    ("Wohnortwahl", "选择居住地；居住地的选择", ()),
    ("Ökobilanz", "生命周期环境影响评价；产品或服务的生态影响核算", ("Ökobilanzen",)),
)


class Command(BaseCommand):
    help = "Import project-curated German-Chinese entries for common lookup gaps."

    @transaction.atomic
    def handle(self, *args, **options):
        created_entries = created_forms = 0
        rows = [(word, pos, gloss, (word[:-1],) if word.endswith(".") else ()) for word, pos, gloss in ENTRIES]
        rows.extend((word, "noun", gloss, forms) for word, gloss, forms in COMPOUND_NOUNS)
        with CORPUS_TERMS.open(encoding="utf-8", newline="") as source:
            rows.extend(
                (row["headword"], row["pos"], row["translation_zh"], row["forms"].split("|") if row["forms"] else ())
                for row in csv.DictReader(source, delimiter="\t")
            )
        for headword, part_of_speech, translation, aliases in rows:
            entry, created = DictionaryEntry.objects.get_or_create(
                source="curated",
                headword=headword,
                translation_zh=translation,
                defaults={
                    "normalized_headword": normalize_dictionary_form(headword),
                    "part_of_speech": part_of_speech,
                },
            )
            created_entries += created
            for form in (headword, *aliases):
                _, created = DictionaryForm.objects.get_or_create(
                    entry=entry,
                    form=form,
                    morphology_tag="",
                    defaults={"normalized_form": normalize_dictionary_form(form)},
                )
                created_forms += created
        self.stdout.write(f"Curated dictionary: {created_entries} new entries, {created_forms} new forms.")
