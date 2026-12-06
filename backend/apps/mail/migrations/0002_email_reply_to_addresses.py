from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("mail", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="email",
            name="reply_to_addresses",
            field=models.TextField(blank=True, default=""),
        ),
    ]
