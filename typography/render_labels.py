"""Render finished interface labels from a locally licensed Thmanyah face."""
import argparse
import base64
from io import BytesIO
import json
from pathlib import Path
import re

from PIL import Image, ImageDraw, ImageFont

project = Path(__file__).resolve().parent.parent
labels = [
    'نحته وأكثر', 'موقع الصالون', 'معاينة الحجز', 'احجز', 'موعدك.',
    'تفاصيل الزيارة', 'العروض والباقات', 'الخدمات', 'اليوم والوقت', 'حجزك',
    'ملخص الحجز', 'اختَر خدماتك', 'أكمل عنوان الزيارة', 'أضف خدمات الأشخاص',
    'اختَر اليوم والوقت', 'راجع الحجز', 'مراجعة الحجز', 'رجوع للحجز',
    'اختيار سريع', 'كل الخدمات', 'في الصالون', 'في البيت', 'أضف الباقة',
    '✓ أضيفت', '+ أضف', 'اختر', 'صباح', 'مساء', 'مع بعض', 'وراء بعض',
    'تعديل', 'أوقات أكثر', 'اعرض خدمات أكثر', 'الإجمالي', 'حلاقة شعر',
    'حلاقة ذقن', 'تحديد الذقن', 'الحد الجنوبي', 'الحد الجنوبي · شعر',
    'الحد الجنوبي · ذقن', 'العناية بالشعر', 'البشرة', 'الحلاقة',
    'اختيارك الحالي', 'الاختيار الجديد', 'الموعد', 'تأكيد الحجز',
    'عرض التأكيد', 'تم إنشاء حجزك', 'رقم الحجز', 'تم', 'اختر اليوم', 'إغلاق',
]
catalog = (project / 'catalog.js').read_text()
labels.extend(name for name in re.findall(r'^  \["([^"]+)",\d+,\d+', catalog, re.M) if len(name) <= 23)

arg = argparse.ArgumentParser()
arg.add_argument('local_face', type=Path)
face = arg.parse_args().local_face
fonts = {size: ImageFont.truetype(face, size, layout_engine=ImageFont.Layout.RAQM) for size in (60, 128)}
drawing = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
labels_output = {}
for label in dict.fromkeys(labels):
    size = 128 if label in ('احجز', 'موعدك.') else 60
    shape = {'font': fonts[size], 'anchor': 'ls', 'direction': 'rtl', 'language': 'ar'}
    left, top, right, bottom = drawing.textbbox((0, 0), label, **shape)
    pad = 3
    image = Image.new('RGBA', (right-left+pad*2, bottom-top+pad*2))
    ImageDraw.Draw(image).text((pad-left, pad-top), label, fill='black', **shape)
    buffer = BytesIO()
    image.save(buffer, 'WEBP', lossless=True, method=6)
    labels_output[label] = [round(image.width/size, 4), round(image.height/size, 4), round((bottom+pad)/size, 4),
                            base64.b64encode(buffer.getvalue()).decode('ascii')]
(project / 'typography' / 'brand-labels.json').write_text(
    json.dumps(labels_output, ensure_ascii=False, separators=(',', ':')) + '\n'
)
