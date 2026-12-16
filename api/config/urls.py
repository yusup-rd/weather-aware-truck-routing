"""URL configuration for the weather routing API."""

from django.urls import path

from core.views import health_check

urlpatterns = [
    path('api/v1/health/', health_check, name='health-check'),
]
