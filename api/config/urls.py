"""URL configuration for the weather routing API."""

from django.urls import path

from core.views import health_check
from assessment.views import RouteAssessmentView
from routing.views import PlaceResolveView, PlaceSearchView

urlpatterns = [
    path('api/v1/health/', health_check, name='health-check'),
    path('api/v1/places/search/', PlaceSearchView.as_view(), name='place-search'),
    path('api/v1/places/resolve/', PlaceResolveView.as_view(), name='place-resolve'),
    path('api/v1/route-assessments/', RouteAssessmentView.as_view(), name='route-assessments'),
]
